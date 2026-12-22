import { isPublic, POST, readPage, youtubeId } from "../../api/preview.mjs";
import { describe, expect, it } from "vitest";

describe("link previews", () => {
  it.each([
    "127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "255.255.255.255",
    "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "64:ff9b::7f00:1", "2002:7f00:1::", "nonsense",
  ])("never reach %s", (address) => expect(isPublic(address)).toBe(false));

  it("reach public addresses", () => {
    expect(isPublic("93.184.215.14")).toBe(true);
    expect(isPublic("2606:4700::6810:84e5")).toBe(true);
  });

  const ask = (body: string, site?: string) =>
    POST(new Request("http://localhost/api/preview", { method: "POST", body, headers: site ? { "sec-fetch-site": site } : {} }));

  it("are only for the app itself", async () => {
    expect((await ask('{"url":"https://a.b"}')).status).toBe(403);
    expect((await ask('{"url":"https://a.b"}', "cross-site")).status).toBe(403);
    expect((await ask("nothing", "same-origin")).status).toBe(400);
  });

  it.each(["http://127.0.0.1/", "http://localhost/", "http://[::1]/", "file:///etc/passwd", "http://example.com:22/", "http://a:b@example.com/"])(
    "refuse %s",
    async (url) => {
      const answer = await ask(JSON.stringify({ url }), "same-origin");
      expect(await answer.json()).toEqual({});
    },
  );

  it("read what pages say about themselves", () => {
    const html = `<html><head><title>Plain &amp; simple</title>
      <meta content="It&#39;s &quot;good&quot;" property="og:title">
      <meta name=description content='About'><meta property="og:image" content="/pic.png">
      <link href="fav.png" rel="shortcut icon"></head>`;
    expect(readPage(html, "https://a.b/c/d")).toEqual({
      title: `It's "good"`, description: "About", image: "https://a.b/pic.png", icon: "https://a.b/c/fav.png",
    });
    expect(readPage("<title>Plain &amp; simple</title>", "https://a.b/c")).toEqual({
      title: "Plain & simple", description: "", image: null, icon: "https://a.b/favicon.ico",
    });
  });

  it("recognise videos", () => {
    expect(youtubeId(new URL("https://youtu.be/dQw4w9WgXcQ"))).toBe("dQw4w9WgXcQ");
    expect(youtubeId(new URL("https://example.com/watch?v=dQw4w9WgXcQ"))).toBeNull();
  });
});
