import { describe, expect, it } from "vitest";
import { buildSwitchPlan, buildSwitchRpc, verifyCurrentReferences } from "../../scripts/media-switch.mjs";
import { DEV_SUPABASE_PROJECT_REF } from "@/lib/config/environment";

const owner = "12345678-1234-1234-1234-123456789abc";
const sha256 = "a".repeat(64);
const oldPath = `${owner}/poster.png`;
const newPath = `${owner}/r2-${sha256}.webp`;
const reference = { table: "films", id: owner, column: "poster_public_path" };
const object = { key: `film-posters/${oldPath}`, bucket: "film-posters", oldPath, newPath, newUrl: `https://media-staging.indiesociety.online/film-posters/${newPath}`, sha256, optimizedBytes: 720, references: [reference] };
const checkpoint = { version: 1, environment: "development", projectRef: DEV_SUPABASE_PROJECT_REF, target: "indie-society-media-staging", completed: [object], failures: [] };

describe("public media reference switch", () => {
  it("creates an atomic, audited compare-and-swap plan and reversible update", () => {
    const plan = buildSwitchPlan(checkpoint);
    expect(buildSwitchRpc(plan)).toEqual({ p_batch_id: plan.batchId, p_changes: plan.changes, p_rollback: false });
    expect(plan.changes[0]).toMatchObject({ ...reference, bucket: "film-posters", oldPath, newPath, sha256 });
    expect(buildSwitchRpc(plan, true).p_rollback).toBe(true);
  });

  it("rejects a stale or withdrawn reference, and verifies the switched state", () => {
    const plan = buildSwitchPlan(checkpoint);
    expect(() => verifyCurrentReferences(plan, { objects: [{ bucket: object.bucket, path: oldPath, references: [reference] }] })).not.toThrow();
    expect(() => verifyCurrentReferences(plan, { objects: [] })).toThrow("Public catalogue changed");
    expect(() => verifyCurrentReferences(plan, { objects: [{ bucket: object.bucket, path: newPath, references: [reference] }] }, true)).not.toThrow();
  });

  it("rejects failed copies, private media, mismatched host, wrong project, and duplicate references", () => {
    expect(() => buildSwitchPlan({ ...checkpoint, failures: [{ key: object.key }] })).toThrow();
    expect(() => buildSwitchPlan({ ...checkpoint, projectRef: "wrong" })).toThrow();
    expect(() => buildSwitchPlan({ ...checkpoint, completed: [{ ...object, bucket: "submission-media", key: `submission-media/${oldPath}` }] })).toThrow();
    expect(() => buildSwitchPlan({ ...checkpoint, completed: [{ ...object, newUrl: `https://media.indiesociety.online/film-posters/${newPath}` }] })).toThrow();
    expect(() => buildSwitchPlan({ ...checkpoint, completed: [{ ...object, references: [reference, reference] }] })).toThrow();
    expect(() => buildSwitchPlan({ ...checkpoint, completed: [{ ...object, references: [{ ...reference, table: "profiles" }] }] })).toThrow();
  });
});
