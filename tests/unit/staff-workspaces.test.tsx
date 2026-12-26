// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { AdminNav, WorkspaceTabs, getStaffWorkspaces } from "@/components/admin/admin-nav";

const { pathname } = vi.hoisted(() => ({ pathname: vi.fn(() => "/admin") }));
vi.mock("next/navigation", () => ({ usePathname: pathname }));
vi.mock("next/link", () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: ReactNode; prefetch?: boolean } & AnchorHTMLAttributes<HTMLAnchorElement>) => {
    void _prefetch;
    return <a href={href} {...rest}>{children}</a>;
  },
}));

afterEach(cleanup);

describe("staff workspaces", () => {
  it("keeps every existing staff route reachable, each in exactly one workspace", () => {
    const routes = getStaffWorkspaces(true).flatMap((workspace) => workspace.destinations.map(({ href }) => href));
    expect(routes).toHaveLength(14);
    expect(new Set(routes).size).toBe(14);
    expect(routes.sort()).toEqual(["/admin", "/admin/analytics", "/admin/audit", "/admin/authorizations", "/admin/curated", "/admin/emails", "/admin/feedback", "/admin/films", "/admin/reports", "/admin/series", "/admin/submissions", "/admin/users", "/admin/viewers", "/admin/youtube"]);
  });

  it("only shows administrator tools to administrators", () => {
    pathname.mockReturnValue("/admin/films");
    render(<><AdminNav isAdmin={false}/><WorkspaceTabs isAdmin={false}/></>);
    const nav = within(screen.getByRole("navigation", { name: "Staff workspaces" }));
    expect(nav.getAllByRole("link")).toHaveLength(5);
    expect(nav.queryByRole("link", { name: "Audience" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Curated films" })).not.toBeInTheDocument();
    expect(getStaffWorkspaces(false).flatMap((workspace) => workspace.destinations.map(({ href }) => href))).not.toEqual(expect.arrayContaining(["/admin/users"]));
  });

  it("marks the correct workspace and tab for nested detail routes", () => {
    pathname.mockReturnValue("/admin/submissions/film-id");
    render(<><AdminNav isAdmin/><WorkspaceTabs isAdmin/></>);
    expect(screen.getByRole("link", { name: "Review", exact: true })).toHaveAttribute("aria-current", "location");
    expect(screen.getByRole("link", { name: "Film submissions", exact: true })).toHaveAttribute("aria-current", "location");
    expect(screen.getByRole("link", { name: "Overview", exact: true })).not.toHaveAttribute("aria-current");
  });

  it("does not display redundant tabs on overview or analytics", () => {
    pathname.mockReturnValue("/admin/analytics");
    render(<><AdminNav isAdmin/><WorkspaceTabs isAdmin/></>);
    expect(screen.getAllByRole("navigation")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Analytics", exact: true })).toHaveAttribute("aria-current", "page");
  });
});
