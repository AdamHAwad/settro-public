import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert";
import {
  classifyFacebookManagedPages,
  fetchFacebookGrantedPermissions,
  fetchFacebookManagedPageInventory,
  fetchFacebookManagedPages,
  fetchFacebookPageReadback,
} from "../../web/src/lib/facebook-connection.js";

function textResponse(payload, ok = true, status = 200) {
  return {
    ok,
    status,
    async text() {
      return JSON.stringify(payload);
    },
  };
}

describe("Facebook connection helpers", () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = global.fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("classifies managed pages correctly", () => {
    assert.equal(classifyFacebookManagedPages([]), "none");
    assert.equal(classifyFacebookManagedPages([{ id: "1" }]), "single");
    assert.equal(
      classifyFacebookManagedPages([{ id: "1" }, { id: "2" }]),
      "multiple"
    );
  });

  it("fetches and normalizes managed Facebook pages", async () => {
    global.fetch = async () =>
      textResponse({
        data: [
          {
            id: "page_1",
            name: "Page One",
            access_token: "page-token-1",
            tasks: ["MANAGE", "CREATE_CONTENT"],
          },
          {
            id: "page_2",
            name: "Page Two",
            access_token: "page-token-2",
            tasks: ["MODERATE"],
          },
          { id: "", name: "Invalid", access_token: "" },
        ],
      });

    const pages = await fetchFacebookManagedPages({
      accessToken: "user-token",
      apiVersion: "v24.0",
    });

    assert.deepEqual(pages, [
      {
        id: "page_1",
        name: "Page One",
        accessToken: "page-token-1",
        tasks: ["MANAGE", "CREATE_CONTENT"],
      },
      {
        id: "page_2",
        name: "Page Two",
        accessToken: "page-token-2",
        tasks: ["MODERATE"],
      },
    ]);
  });

  it("keeps Facebook Pages in inventory even when Meta omits a page access token", async () => {
    global.fetch = async () =>
      textResponse({
        data: [
          { id: "page_1", name: "Page One", tasks: ["MANAGE"] },
          { id: "page_2", name: "Page Two", access_token: "page-token-2" },
        ],
      });

    const inventory = await fetchFacebookManagedPageInventory({
      accessToken: "user-token",
      apiVersion: "v25.0",
    });
    const connectablePages = await fetchFacebookManagedPages({
      accessToken: "user-token",
      apiVersion: "v25.0",
    });

    assert.deepEqual(inventory, [
      {
        id: "page_1",
        name: "Page One",
        accessToken: null,
        hasAccessToken: false,
        tasks: ["MANAGE"],
      },
      {
        id: "page_2",
        name: "Page Two",
        accessToken: "page-token-2",
        hasAccessToken: true,
        tasks: [],
      },
    ]);
    assert.deepEqual(connectablePages, [
      {
        id: "page_2",
        name: "Page Two",
        accessToken: "page-token-2",
        tasks: [],
      },
    ]);
  });

  it("classifies granted and declined Facebook permissions", async () => {
    global.fetch = async () =>
      textResponse({
        data: [
          { permission: "pages_show_list", status: "granted" },
          { permission: "pages_manage_posts", status: "declined" },
          { permission: "publish_video", status: "expired" },
          { permission: "pages_messaging", status: "pending" },
        ],
      });

    const permissions = await fetchFacebookGrantedPermissions({
      accessToken: "user-token",
      apiVersion: "v25.0",
    });

    assert.deepEqual(permissions, {
      granted: ["pages_show_list"],
      declined: ["pages_manage_posts"],
      expired: ["publish_video"],
      pending: ["pages_messaging"],
    });
  });

  it("returns connected page metadata and latest videos", async () => {
    const queue = [
      textResponse({ id: "page_1", name: "Page One" }),
      textResponse({
        data: [
          {
            id: "video_1",
            description: "Fresh lunch special",
            updated_time: "2026-03-04T12:00:00+0000",
          },
          {
            id: "video_2",
            updated_time: "2026-03-03T12:00:00+0000",
          },
        ],
      }),
    ];

    global.fetch = async () => {
      const next = queue.shift();
      if (!next) throw new Error("Unexpected fetch call");
      return next;
    };

    const readback = await fetchFacebookPageReadback({
      pageId: "page_1",
      pageAccessToken: "page-token-1",
      limit: 5,
    });

    assert.deepEqual(readback, {
      page: { id: "page_1", name: "Page One" },
      videos: [
        {
          id: "video_1",
          description: "Fresh lunch special",
          updatedTime: "2026-03-04T12:00:00+0000",
        },
        {
          id: "video_2",
          description: null,
          updatedTime: "2026-03-03T12:00:00+0000",
        },
      ],
    });
  });

  it("returns an empty video list when Meta has no Facebook videos", async () => {
    const queue = [
      textResponse({ id: "page_1", name: "Page One" }),
      textResponse({ data: [] }),
    ];

    global.fetch = async () => {
      const next = queue.shift();
      if (!next) throw new Error("Unexpected fetch call");
      return next;
    };

    const readback = await fetchFacebookPageReadback({
      pageId: "page_1",
      pageAccessToken: "page-token-1",
      limit: 5,
    });

    assert.deepEqual(readback.videos, []);
  });

  it("surfaces Meta readback errors", async () => {
    const queue = [
      textResponse({ id: "page_1", name: "Page One" }),
      textResponse(
        { error: { message: "Permissions error" } },
        false,
        400
      ),
    ];

    global.fetch = async () => {
      const next = queue.shift();
      if (!next) throw new Error("Unexpected fetch call");
      return next;
    };

    await assert.rejects(
      () =>
        fetchFacebookPageReadback({
          pageId: "page_1",
          pageAccessToken: "page-token-1",
          limit: 5,
        }),
      /Permissions error/
    );
  });
});
