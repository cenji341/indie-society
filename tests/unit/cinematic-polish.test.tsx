// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/form-controls";
import { ShareButton } from "@/components/shared/share-button";
import { TrafficChart } from "@/components/admin/traffic-charts";

afterEach(cleanup);

describe("cinematic UI primitives", () => {
  it("retains native button and form semantics when applying polish styles", async () => {
    const user = userEvent.setup();
    render(<><label htmlFor="title">Title</label><Input id="title" /><Button disabled>Save</Button></>);
    const input = screen.getByRole("textbox", { name: "Title" });
    await user.type(input, "Example film");
    expect(input).toHaveValue("Example film");
    expect(input).toHaveClass("ui-field");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save" })).toHaveClass("ui-button");
  });

  it("keeps animated dialogs keyboard-dismissible and restores focus", async () => {
    const user = userEvent.setup();
    render(<Dialog><DialogTrigger asChild><Button>Open panel</Button></DialogTrigger><DialogContent><DialogTitle>Panel</DialogTitle><Button>Continue</Button></DialogContent></Dialog>);
    const trigger = screen.getByRole("button", { name: "Open panel" });
    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "Panel" })).toHaveClass("ui-dialog");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("uses an accessible dialog when clipboard sharing is unavailable", async () => {
    const user = userEvent.setup();
    const clipboard = vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("Clipboard denied"));
    try {
      render(<ShareButton title="Fixture Film" path="/films/fixture" />);
      const trigger = screen.getByRole("button", { name: "Share Fixture Film" });
      await user.click(trigger);
      expect(await screen.findByRole("dialog", { name: "Share Fixture Film" })).toBeInTheDocument();
      expect(screen.getByLabelText("Link to share")).toHaveValue(new URL("/films/fixture", window.location.origin).href);
      await user.click(screen.getByRole("button", { name: "Done" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
    } finally { clipboard.mockRestore(); }
  });

  it("handles an empty analytics interval without attempting to format missing data", () => {
    render(<TrafficChart buckets={[]} />);
    expect(screen.getByText("No recorded intervals in this period.")).toBeInTheDocument();
  });
});
