import test from "node:test";
import assert from "node:assert/strict";

function createFakeAdminClient({
  restaurant,
  existingSlugs = [],
  updateFailures = [],
}) {
  const state = {
    restaurant: { ...restaurant },
    existingSlugs: new Set(existingSlugs),
    updateFailures: [...updateFailures],
    updateCalls: [],
  };

  return {
    state,
    from(table) {
      assert.equal(table, "restaurants");

      return {
        select(columns) {
          const trimmed = String(columns).trim();

          if (trimmed === "id, name, dba_name, legal_business_name, website_slug") {
            return {
              eq(field, value) {
                assert.equal(field, "id");
                assert.equal(value, state.restaurant.id);
                return {
                  async single() {
                    return {
                      data: { ...state.restaurant },
                      error: null,
                    };
                  },
                };
              },
            };
          }

          if (trimmed === "id") {
            const filters = {};
            return {
              eq(field, value) {
                filters[field] = value;
                return this;
              },
              neq(field, value) {
                filters[`neq:${field}`] = value;
                return this;
              },
              async maybeSingle() {
                assert.equal(filters["neq:id"], state.restaurant.id);
                const slug = filters.website_slug;
                if (!slug || !state.existingSlugs.has(slug)) {
                  return { data: null, error: null };
                }
                return {
                  data: { id: "conflict-restaurant" },
                  error: null,
                };
              },
            };
          }

          throw new Error(`Unexpected select: ${trimmed}`);
        },
        update(payload) {
          return {
            eq(field, value) {
              assert.equal(field, "id");
              assert.equal(value, state.restaurant.id);
              return {
                async select() {
                  throw new Error("Unexpected select() after update()");
                },
                async maybeSingle() {
                  throw new Error("Unexpected maybeSingle() after update()");
                },
                async single() {
                  throw new Error("Unexpected single() after update()");
                },
                async then() {
                  throw new Error("Unexpected then() after update()");
                },
              };
            },
          };
        },
      };
    },
  };
}

function attachUpdateBehavior(admin) {
  const originalFrom = admin.from.bind(admin);
  admin.from = function from(table) {
    const relation = originalFrom(table);
    return {
      ...relation,
      update(payload) {
        return {
          eq(field, value) {
            assert.equal(field, "id");
            assert.equal(value, admin.state.restaurant.id);
            admin.state.updateCalls.push(payload.website_slug);

            return {
              async then(resolve) {
                return resolve(await this.execute());
              },
              async execute() {
                const failure = admin.state.updateFailures.shift();
                if (failure) {
                  if (failure.code === "23505") {
                    admin.state.existingSlugs.add(payload.website_slug);
                  }
                  return { error: failure };
                }
                admin.state.restaurant.website_slug = payload.website_slug;
                admin.state.existingSlugs.add(payload.website_slug);
                return { error: null };
              },
            };
          },
        };
      },
    };
  };
  return admin;
}

test("ensureRestaurantWebsiteSlug returns an existing slug unchanged", async () => {
  const { ensureRestaurantWebsiteSlug } = await import("./restaurant-website-slug.mjs");
  const admin = attachUpdateBehavior(
    createFakeAdminClient({
      restaurant: {
        id: "restaurant-1234",
        name: "Harbor Hearth",
        dba_name: "Harbor Hearth Dining Room",
        legal_business_name: "Harbor Hearth LLC",
        website_slug: "harbor-hearth",
      },
    })
  );

  const result = await ensureRestaurantWebsiteSlug(admin, "restaurant-1234");

  assert.deepEqual(result, { slug: "harbor-hearth", alreadyExists: true });
  assert.deepEqual(admin.state.updateCalls, []);
});

test("ensureRestaurantWebsiteSlug prefers dba, then legal business name, then restaurant name", async () => {
  const { ensureRestaurantWebsiteSlug } = await import("./restaurant-website-slug.mjs");

  const dbaAdmin = attachUpdateBehavior(
    createFakeAdminClient({
      restaurant: {
        id: "restaurant-dba",
        name: "Fallback Name",
        dba_name: "Roc Local",
        legal_business_name: "Roc Local LLC",
        website_slug: null,
      },
    })
  );
  const legalAdmin = attachUpdateBehavior(
    createFakeAdminClient({
      restaurant: {
        id: "restaurant-legal",
        name: "Fallback Name",
        dba_name: "",
        legal_business_name: "Roc Local LLC",
        website_slug: null,
      },
    })
  );
  const nameAdmin = attachUpdateBehavior(
    createFakeAdminClient({
      restaurant: {
        id: "restaurant-name",
        name: "Roc Local",
        dba_name: "",
        legal_business_name: "",
        website_slug: null,
      },
    })
  );

  assert.deepEqual(await ensureRestaurantWebsiteSlug(dbaAdmin, "restaurant-dba"), {
    slug: "roc-local",
    alreadyExists: false,
  });
  assert.deepEqual(await ensureRestaurantWebsiteSlug(legalAdmin, "restaurant-legal"), {
    slug: "roc-local-llc",
    alreadyExists: false,
  });
  assert.deepEqual(await ensureRestaurantWebsiteSlug(nameAdmin, "restaurant-name"), {
    slug: "roc-local",
    alreadyExists: false,
  });
});

test("ensureRestaurantWebsiteSlug falls back to restaurant id and suffixes for uniqueness", async () => {
  const { ensureRestaurantWebsiteSlug } = await import("./restaurant-website-slug.mjs");
  const admin = attachUpdateBehavior(
    createFakeAdminClient({
      restaurant: {
        id: "12345678-aaaa-bbbb-cccc-1234567890ab",
        name: "",
        dba_name: "",
        legal_business_name: "",
        website_slug: null,
      },
      existingSlugs: ["restaurant-12345678"],
    })
  );

  const result = await ensureRestaurantWebsiteSlug(admin, "12345678-aaaa-bbbb-cccc-1234567890ab");

  assert.deepEqual(result, {
    slug: "restaurant-12345678-1",
    alreadyExists: false,
  });
  assert.deepEqual(admin.state.updateCalls, ["restaurant-12345678-1"]);
});

test("ensureRestaurantWebsiteSlug retries after a unique-conflict update race", async () => {
  const { ensureRestaurantWebsiteSlug } = await import("./restaurant-website-slug.mjs");
  const admin = attachUpdateBehavior(
    createFakeAdminClient({
      restaurant: {
        id: "restaurant-race",
        name: "Roc Local",
        dba_name: "",
        legal_business_name: "",
        website_slug: null,
      },
      updateFailures: [{ code: "23505", message: "duplicate key value violates unique constraint" }],
    })
  );

  const result = await ensureRestaurantWebsiteSlug(admin, "restaurant-race");

  assert.deepEqual(result, {
    slug: "roc-local-1",
    alreadyExists: false,
  });
  assert.deepEqual(admin.state.updateCalls, ["roc-local", "roc-local-1"]);
});
