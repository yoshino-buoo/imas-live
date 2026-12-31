import asyncio
import json
import time
import unittest
from unittest.mock import patch

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from server.app import create_app
from server.bilibili import MAX_PAGE_BYTES, room_ids_from_page


def event_page():
    event = {"layerTree": [{"slots": [{"children": [
        {"name": "EraImage", "props": {"roomId": "1234"}},
        {"name": "EraLiveNonRevenuePlayer", "props": {"roomsConfig": [
            {"roomId": "8301201", "tabText": None},
            {"roomId": "8301202", "tabText": "纯净流"},
        ]}},
    ]}]}]}
    return f"<script>window.__BILIACT_EVAPAGEDATA__ = {json.dumps(event)}\nwindow.other = {{}}</script>"


class BilibiliLivePageTests(unittest.TestCase):
    def test_event_page_returns_configured_live_rooms_in_order(self):
        self.assertEqual(room_ids_from_page(event_page()), ["8301201", "8301202"])

    def test_normal_room_resolves_short_url_to_room_id(self):
        room = {"roomInitRes": {"code": 0, "data": {"short_id": 1234, "room_id": 9196015}}}
        page = f"<script>window.__NEPTUNE_IS_MY_WAIFU__={json.dumps(room)}</script>"
        self.assertEqual(room_ids_from_page(page), ["9196015"])

    def test_unavailable_metadata_has_no_room_id(self):
        page = '<script>window.__NEPTUNE_IS_MY_WAIFU__={"roomInitRes":{"code":-404}}</script>'
        self.assertEqual(room_ids_from_page(page), [])


class BilibiliLiveResolverTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.activity_requests = []

        async def room_init(request):
            if request.query.get("id") != "521":
                raise web.HTTPNotFound()
            return web.json_response({"code": 0, "data": {"short_id": 521, "room_id": 9567001}})

        async def serve_event(request):
            public_id = request.match_info["id"]
            self.activity_requests.append(public_id)
            redirect = {"8301201": "/431", "8301202": "/64091", "64091": "/432"}.get(public_id)
            if redirect:
                raise web.HTTPFound(redirect)
            if public_id in {"431", "432", "433"}:
                return web.Response(text=event_page(), content_type="text/html")
            raise web.HTTPNotFound()

        async def room_info(request):
            if request.query.get("room_id") != "9567001":
                return web.json_response({"code": 1, "message": "not found"})
            return web.json_response({"code": 0, "data": {"room_id": 9567001, "title": "  MyGO!!!!! 特別生放送  "}})

        async def play_info(request):
            place = {"host": "https://d1.bilivideo.com", "extra": "sign=1"}
            other = {"host": "https://example.com", "extra": "sign=1"}
            room = request.query.get("room_id")
            if room == "9567002":
                return web.json_response({"code": 0, "data": {"playurl_info": None}})
            def form(name, quality, path, *places):
                return {"format_name": name, "codec": [{"current_qn": quality, "base_url": path, "url_info": list(places)}]}
            return web.json_response({"code": 0, "data": {"playurl_info": {"playurl": {"stream": [
                {"format": [form("flv", 80, "/live.flv?", place)]},
                {"format": [form("ts", 80, "/ts.m3u8?", place), form("fmp4", 250, "/big/index.m3u8?", place),
                            form("fmp4", 150, "/small/index.m3u8?", other, place)]},
            ]}}}})

        async def vod_view(request):
            if request.query.get("bvid") != "BV1xx411c7mD":
                return web.json_response({"code": -404, "message": "nothing found"})
            return web.json_response({
                "code": 0,
                "data": {
                    "title": "MyGO!!!!! 6th LIVE「見つけた景色、たずさえて」",
                    "pages": [
                        {"page": 1, "part": "DAY1"},
                        {"page": 2, "part": "DAY2 往欄印"},
                    ],
                },
            })

        provider = web.Application()
        provider.router.add_get("/room/v1/Room/room_init", room_init)
        provider.router.add_get("/room/v1/Room/get_info", room_info)
        provider.router.add_get("/xlive/web-room/v2/index/getRoomPlayInfo", play_info)
        provider.router.add_get("/x/web-interface/view", vod_view)
        provider.router.add_get("/{id}", serve_event)
        upstream = TestServer(provider)
        await upstream.start_server()
        self.addAsyncCleanup(upstream.close)
        origin = upstream.make_url("/").origin()
        self.enterContext(
            patch.multiple("server.bilibili", VOD_API_ORIGIN=origin, LIVE_ORIGIN=origin, LIVE_API_ORIGIN=origin)
        )
        self.client = TestClient(TestServer(create_app()))
        self.addAsyncCleanup(self.client.close)
        await self.client.start_server()

    async def assert_resolved(self, public_id, room_id):
        async with self.client.get(f"/bilibili/live/{public_id}") as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(await response.json(), {"room_id": room_id})

    async def test_distinguishes_aliases_that_return_identical_activity_pages(self):
        await self.assert_resolved("431", "8301201")
        await self.assert_resolved("432", "8301202")

    async def test_resolves_uncatalogued_short_room_with_room_init_api(self):
        await self.assert_resolved("521", "9567001")
        self.assertEqual(self.activity_requests, [])

    async def test_preserves_explicit_canonical_feed(self):
        await self.assert_resolved("8301202", "8301202")

    async def test_uses_first_feed_when_no_candidate_redirects_to_activity_page(self):
        await self.assert_resolved("433", "8301201")

    async def test_resolves_vod_title_and_multi_page_part(self):
        async with self.client.get("/bilibili/title/vod/BV1xx411c7mD") as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(await response.json(), {"title": "MyGO!!!!! 6th LIVE「見つけた景色、たずさえて」"})

        async with self.client.get("/bilibili/title/vod/BV1xx411c7mD?p=2") as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(
                await response.json(),
                {"title": "MyGO!!!!! 6th LIVE「見つけた景色、たずさえて」", "part": "DAY2 往欄印"},
            )

        async with self.client.get("/bilibili/title/vod/invalid") as response:
            self.assertEqual(response.status, 404)
        for page in ("0", "01", "10000", "first"):
            with self.subTest(page=page):
                async with self.client.get("/bilibili/title/vod/BV1xx411c7mD", params={"p": page}) as response:
                    self.assertEqual(response.status, 404)

    async def test_resolves_live_room_title(self):
        async with self.client.get("/bilibili/title/live/9567001") as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(await response.json(), {"title": "MyGO!!!!! 特別生放送"})

        async with self.client.get("/bilibili/title/live/9999999") as response:
            self.assertEqual(response.status, 404)

    async def test_live_sound_uses_the_smallest_stream_on_a_known_host(self):
        async with self.client.get("/bilibili/live/9567001/sound") as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(response.headers["Cache-Control"], "no-store")
            self.assertEqual(await response.json(), {"src": "https://d1.bilivideo.com/small/index.m3u8?sign=1"})
        for room, headers, status in (
            ("9567002", {}, 404), ("0", {}, 404), ("9567001", {"Sec-Fetch-Site": "cross-site"}, 403),
        ):
            with self.subTest(room=room, headers=headers):
                async with self.client.get(f"/bilibili/live/{room}/sound", headers=headers) as response:
                    self.assertEqual(response.status, status)

class BilibiliVodResolverTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.bvids = []
        self.playback_requests = []
        self.playback_by_quality = {}
        self.lost = 0
        self.video_url = f"https://node.bilivideo.com/video.mp4?token=test%2Bsignature&deadline={int(time.time()) + 600}"
        self.playback = {"code": 0, "data": {"format": "mp4", "durl": [{"url": self.video_url}]}}
        self.room_video = {"type": "vod", "bv": "BV1B7411m7LV", "p": 2}
        self.metadata = {"code": 0, "data": [
            {"page": 1, "duration": 590, "cid": 100},
            {"page": 2, "duration": 62, "cid": 200},
        ]}

        async def pagelist(request):
            self.bvids.append(request.query.get("bvid"))
            return web.json_response(self.metadata)

        async def playurl(request):
            self.playback_requests.append(dict(request.query))
            self.assertNotIn("Cookie", request.headers)
            self.assertNotIn("Referer", request.headers)
            if self.lost:
                self.lost -= 1
                return web.Response(status=502)
            return web.json_response(self.playback_by_quality.get(request.query["qn"], self.playback))

        provider = web.Application()
        provider.router.add_get("/x/player/pagelist", pagelist)
        provider.router.add_get("/x/player/playurl", playurl)
        upstream = TestServer(provider)
        await upstream.start_server()
        self.addAsyncCleanup(upstream.close)
        self.enterContext(patch("server.bilibili.VOD_API_ORIGIN", upstream.make_url("/").origin()))
        self.enterContext(patch("server.app.RoomRelay.room_video_state", side_effect=lambda code: (
            {"video": self.room_video} if code == "room01" else None
        )))
        self.client = TestClient(TestServer(create_app()))
        self.addAsyncCleanup(self.client.close)
        await self.client.start_server()

    async def test_returns_exact_part_duration(self):
        async with self.client.get("/bilibili/vod/BV1B7411m7LV/2") as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(await response.json(), {"duration": 62})
        self.assertEqual(self.bvids, ["BV1B7411m7LV"])

    async def test_source_resolves_exact_part_and_preserves_signed_url(self):
        async with self.client.get("/bilibili/vod/BV1B7411m7LV/2/source?room=room01") as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(response.headers.get("Cache-Control"), "no-store")
            self.assertEqual(await response.json(), {"src": self.video_url, "given": 64, "duration": 62})
        self.assertEqual(self.playback_requests, [{
            "bvid": "BV1B7411m7LV", "cid": "200", "qn": "64", "fnval": "1", "platform": "html5",
        }])

    async def test_source_accepts_720p_and_can_ask_for_360p(self):
        high = self.video_url.replace("video.mp4", "high.mp4")
        self.playback_by_quality["64"] = {"code": 0, "data": {"format": "mp4720", "durl": [{"url": high}]}}
        for query, want in (("", high), ("&q=720", high), ("&q=360", self.video_url)):
            with self.subTest(query=query):
                async with self.client.get("/bilibili/vod/BV1B7411m7LV/2/source?room=room01" + query) as response:
                    self.assertEqual(response.status, 200)
                    self.assertEqual((await response.json())["src"], want)
        self.assertEqual([entry["qn"] for entry in self.playback_requests], ["64", "16"])
        async with self.client.get("/bilibili/vod/BV1B7411m7LV/2/source?room=room01&q=9999") as response:
            self.assertEqual(response.status, 404)

    async def test_source_takes_the_best_size_there_is(self):
        def answer(given):
            return {"code": 0, "data": {"format": "mp4", "quality": given, "durl": [
                {"url": self.video_url.replace("video.mp4", f"{given}.mp4")}]}}
        refused = {"code": -403}
        cases = (  # What Bilibili answers when asked for 1080P, 720P and 360P; what is played; what was asked.
            ((80, 16, 16), 80, ["80"]),
            ((64, 64, 16), 64, ["80"]),
            ((16, 64, 16), 64, ["80", "64"]),
            ((refused, 64, 16), 64, ["80", "64"]),
            ((16, refused, 16), 16, ["80", "64", "16"]),
            ((16, 16, 16), 16, ["80", "64"]),
            ((refused, refused, 16), 16, ["80", "64", "16"]),
            ((16, refused, refused), 16, ["80", "64", "16"]),
        )
        for number, (answers, want, asked) in enumerate(cases, 10):
            with self.subTest(answers=answers):
                self.playback_requests.clear()
                self.metadata["data"].append({"page": number, "duration": 62, "cid": number})
                self.playback_by_quality.update(
                    (code, given if given is refused else answer(given)) for code, given in zip(("80", "64", "16"), answers))
                async with self.client.get(f"/bilibili/vod/BV1B7411m7LV/{number}/solo?q=1080") as response:
                    self.assertEqual(response.status, 200)
                    source = await response.json()
                self.assertEqual((source["given"], source["src"].rsplit("/", 1)[1].split("?")[0]), (want, f"{want}.mp4"))
                self.assertEqual([entry["qn"] for entry in self.playback_requests], asked)

    async def test_source_falls_back_to_360p(self):
        for refused in ({"code": -403}, {"code": 0, "data": {"format": "flv720", "durl": []}}):
            with self.subTest(refused=refused):
                self.playback_requests.clear()
                self.playback_by_quality["64"] = refused
                self.room_video["p"] = 1 if refused["code"] else 2
                async with self.client.get(
                    f"/bilibili/vod/BV1B7411m7LV/{self.room_video['p']}/source?room=room01"
                ) as response:
                    self.assertEqual(response.status, 200)
                    self.assertEqual((await response.json())["src"], self.video_url)
                self.assertEqual([entry["qn"] for entry in self.playback_requests], ["64", "16"])

    async def test_solo_source_needs_no_room_but_refuses_other_sites(self):
        path = "/bilibili/vod/BV1B7411m7LV/2/solo"
        async with self.client.get(path, headers={"Sec-Fetch-Site": "cross-site"}) as response:
            self.assertEqual(response.status, 403)
        self.assertEqual(self.bvids, [])
        for headers in ({"Sec-Fetch-Site": "same-origin"}, {}):
            async with self.client.get(path, headers=headers) as response:
                self.assertEqual(response.status, 200)
                self.assertEqual(await response.json(), {"src": self.video_url, "given": 64, "duration": 62})
        async with self.client.get("/bilibili/vod/bad/2/solo") as response:
            self.assertEqual(response.status, 404)

    async def test_source_rejects_incompatible_formats_and_untrusted_urls(self):
        for playback in (
            {"format": "dash", "durl": []},
            {"format": "mp4", "durl": [{"url": self.video_url}, {"url": self.video_url}]},
            {"format": "mp4", "durl": [{"url": "http://node.bilivideo.com/video.mp4"}]},
            {"format": "mp4", "durl": [{"url": "https://node.bilivideo.com.example.net/video.mp4"}]},
            {"format": "mp4", "durl": [{"url": "https://node.bilivideo.com:444/video.mp4"}]},
            {"format": "mp4", "durl": [{"url": "https://user@node.bilivideo.com/video.mp4"}]},
        ):
            with self.subTest(playback=playback):
                self.playback = {"code": 0, "data": playback}
                async with self.client.get("/bilibili/vod/BV1B7411m7LV/2/source?room=room01") as response:
                    self.assertEqual(response.status, 502)
        self.playback = {"code": 0, "data": {"format": "mp4", "durl": [{"url": self.video_url}]}}
        async with self.client.get("/bilibili/vod/BV1B7411m7LV/2/source?room=room01") as response:
            self.assertEqual(response.status, 200)

    async def test_source_unknown_part_does_not_request_playback_metadata(self):
        self.room_video["p"] = 3
        async with self.client.get("/bilibili/vod/BV1B7411m7LV/3/source?room=room01") as response:
            self.assertEqual(response.status, 404)
        self.assertEqual(self.bvids, ["BV1B7411m7LV"])
        self.assertEqual(self.playback_requests, [])

    async def test_source_requires_matching_room_video_before_upstream(self):
        for path in (
            "/bilibili/vod/BV1B7411m7LV/2/source",
            "/bilibili/vod/BV1B7411m7LV/2/source?room=otherroom",
            "/bilibili/vod/BV1B7411m7LV/1/source?room=room01",
            "/bilibili/vod/BV1Q541167Qg/2/source?room=room01",
        ):
            with self.subTest(path=path):
                async with self.client.get(path) as response:
                    self.assertEqual(response.status, 404)
        self.assertEqual(self.bvids, [])

    async def test_source_coalesces_concurrent_and_recent_matching_requests(self):
        async def requested_source():
            async with self.client.get("/bilibili/vod/BV1B7411m7LV/2/source?room=room01") as response:
                self.assertEqual(response.status, 200)
                return await response.json()

        want = {"src": self.video_url, "given": 64, "duration": 62}
        self.assertEqual(await asyncio.gather(*(requested_source() for _ in range(8))), [want] * 8)
        self.assertEqual(await requested_source(), want)
        self.assertEqual(self.bvids, ["BV1B7411m7LV"])
        self.assertEqual(len(self.playback_requests), 1)

    async def test_source_rejects_expired_cdn_address(self):
        self.playback["data"]["durl"][0]["url"] = "https://node.bilivideo.com/video.mp4?deadline=1"
        async with self.client.get("/bilibili/vod/BV1B7411m7LV/2/source?room=room01") as response:
            self.assertEqual(response.status, 502)

    async def test_source_offers_the_same_file_on_several_servers(self):
        deadline = int(time.time()) + 600
        tail = f"/upgcxcode/1/2/3.mp4?token=a%2Bb&hdnts=exp%3D1~hmac=2&deadline={deadline}"
        akamai = "https://upos-hz-mirrorakam.akamaized.net" + tail
        near, *others = ("https://" + host + tail for host in (
            "upos-sz-mirrorcosov.bilivideo.com", "upos-sz-mirrorcos.bilivideo.com",
            "upos-sz-mirrorali.bilivideo.com", "upos-tf-all-hw.bilivideo.com",
        ))
        for page, issued, mirror, want in (
            (1, akamai, "", [akamai, near, *others]),
            (2, near, "", [near, *others]),
            (3, akamai, "upos-sz-mirrorbd.bilivideo.com", [akamai, near, *others, "https://upos-sz-mirrorbd.bilivideo.com" + tail]),
        ):
            with self.subTest(issued=issued, mirror=mirror):
                self.playback = {"code": 0, "data": {"format": "mp4", "durl": [{"url": issued, "size": 5000}]}}
                if page > 2:
                    self.metadata["data"].append({"page": page, "duration": 62, "cid": 300})
                with patch.dict("os.environ", {"MYGO_BILIBILI_CDN_HOST": mirror}):
                    async with self.client.get(f"/bilibili/vod/BV1B7411m7LV/{page}/solo") as response:
                        self.assertEqual(response.status, 200)
                        source = await response.json()
                self.assertEqual(source["src"], want[-1] if mirror else want[0])
                self.assertEqual(source["srcs"], want)
                self.assertEqual(source["size"], 5000)

    async def test_source_asks_again_when_bilibili_gives_no_answer(self):
        high = self.video_url.replace("video.mp4", "high.mp4")
        self.playback_by_quality["64"] = {"code": 0, "data": {"format": "mp4720", "durl": [{"url": high}]}}
        self.lost = 1
        async with self.client.get("/bilibili/vod/BV1B7411m7LV/2/solo") as response:
            self.assertEqual(response.status, 200)
            self.assertEqual((await response.json())["src"], high)
        self.assertEqual([entry["qn"] for entry in self.playback_requests], ["64", "64"])

    async def test_source_keeps_the_last_good_address_when_bilibili_refuses(self):
        path = "/bilibili/vod/BV1B7411m7LV/2/solo"
        with patch("server.bilibili.SOURCE_CACHE_SECONDS", 0):
            async with self.client.get(path) as response:
                want = await response.json()
            self.metadata = {"code": -412}
            async with self.client.get(path) as response:
                self.assertEqual(response.status, 200)
                self.assertEqual(await response.json(), want)
            async with self.client.get("/bilibili/vod/BV1B7411m7LV/1/solo") as response:
                self.assertEqual(response.status, 502)
            self.metadata = {"code": -404}
            async with self.client.get(path) as response:
                self.assertEqual(response.status, 404)

    async def test_source_rewrites_overseas_cdn_when_configured(self):
        deadline = int(time.time()) + 600
        cases = (
            (
                f"https://upos-hz-mirrorakam.akamaized.net/upgcxcode/1/2/3.mp4?token=a%2Bb&deadline={deadline}",
                {"MYGO_BILIBILI_CDN_HOST": "upos-sz-mirrorcos.bilivideo.com"},
                f"https://upos-sz-mirrorcos.bilivideo.com/upgcxcode/1/2/3.mp4?token=a%2Bb&deadline={deadline}",
            ),
            (
                f"https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/1/2/3.mp4?token=a%2Bb&deadline={deadline}",
                {"MYGO_BILIBILI_CDN_HOST": "upos-sz-mirrorcos.bilivideo.com"},
                f"https://upos-sz-mirrorcos.bilivideo.com/upgcxcode/1/2/3.mp4?token=a%2Bb&deadline={deadline}",
            ),
            (
                f"https://upos-hz-mirrorakam.akamaized.net/upgcxcode/1/2/3.mp4?token=a%2Bb&deadline={deadline}",
                {},
                f"https://upos-hz-mirrorakam.akamaized.net/upgcxcode/1/2/3.mp4?token=a%2Bb&deadline={deadline}",
            ),
            (
                f"https://node.bilivideo.com/upgcxcode/1/2/3.mp4?token=a%2Bb&deadline={deadline}",
                {"MYGO_BILIBILI_CDN_HOST": "upos-sz-mirrorcos.bilivideo.com"},
                f"https://node.bilivideo.com/upgcxcode/1/2/3.mp4?token=a%2Bb&deadline={deadline}",
            ),
        )
        for index, (source_url, env, want) in enumerate(cases, start=1):
            with self.subTest(source_url=source_url, env=env):
                self.playback = {"code": 0, "data": {"format": "mp4", "durl": [{"url": source_url}]}}
                self.room_video["p"] = index
                if index > len(self.metadata["data"]):
                    self.metadata["data"].append({"page": index, "duration": 62, "cid": 200 + index})
                with patch.dict("os.environ", env, clear=False):
                    if "MYGO_BILIBILI_CDN_HOST" not in env:
                        import os
                        os.environ.pop("MYGO_BILIBILI_CDN_HOST", None)
                    async with self.client.get(f"/bilibili/vod/BV1B7411m7LV/{index}/solo?q=720") as response:
                        self.assertEqual(response.status, 200)
                        self.assertEqual((await response.json())["src"], want)

    async def test_unknown_part_and_video_return_not_found(self):
        async with self.client.get("/bilibili/vod/BV1B7411m7LV/3") as response:
            self.assertEqual(response.status, 404)
        self.metadata = {"code": -404}
        async with self.client.get("/bilibili/vod/BV1B7411m7LV/1") as response:
            self.assertEqual(response.status, 404)

    async def test_rejects_invalid_video_id_and_page_before_requesting_metadata(self):
        for suffix in ("invalid/1", "BV1B7411m7LV/0", "BV1B7411m7LV/10000", "BV1B7411m7LV/1e2"):
            with self.subTest(suffix=suffix):
                async with self.client.get(f"/bilibili/vod/{suffix}") as response:
                    self.assertEqual(response.status, 404)
        self.assertEqual(self.bvids, [])

    async def test_upstream_errors_return_bad_gateway(self):
        for metadata in (
            {"code": -412},
            {"code": 0, "data": {"1": 590}},
            {"code": 0, "data": [{"page": 1, "duration": -1}]},
            {"code": 0, "data": [], "padding": " " * MAX_PAGE_BYTES},
        ):
            with self.subTest(code=metadata["code"], data=metadata.get("data")):
                self.metadata = metadata
                async with self.client.get("/bilibili/vod/BV1B7411m7LV/1") as response:
                    self.assertEqual(response.status, 502)
