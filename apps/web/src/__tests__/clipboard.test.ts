import { afterEach, describe, expect, it, vi } from "vitest";

import { copyTextToClipboard } from "../lib/clipboard";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("copyTextToClipboard (WEB-P3-05)", () => {
  it("uses navigator.clipboard when available", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    await expect(copyTextToClipboard("https://lan.example/?code=ABCD")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("https://lan.example/?code=ABCD");
  });

  it("falls back to execCommand on LAN HTTP and reports success", async () => {
    vi.stubGlobal("navigator", {});
    let removed = false;
    const textarea = {
      value: "",
      style: {} as Record<string, string>,
      setAttribute: vi.fn(),
      select: vi.fn(),
    };
    const execCommand = vi.fn(() => true);
    vi.stubGlobal("document", {
      createElement: vi.fn(() => textarea),
      body: {
        appendChild: vi.fn(),
        removeChild: vi.fn(() => {
          removed = true;
        }),
      },
      execCommand,
    });

    await expect(copyTextToClipboard("room-code")).resolves.toBe(true);
    expect(textarea.value).toBe("room-code");
    expect(textarea.select).toHaveBeenCalled();
    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(removed).toBe(true);
  });

  it("reports failure instead of a false Copied state", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    const textarea = {
      value: "",
      style: {} as Record<string, string>,
      setAttribute: vi.fn(),
      select: vi.fn(),
    };
    vi.stubGlobal("document", {
      createElement: vi.fn(() => textarea),
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
      execCommand: vi.fn(() => false),
    });

    await expect(copyTextToClipboard("room-code")).resolves.toBe(false);
  });
});
