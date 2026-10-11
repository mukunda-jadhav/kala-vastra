import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
export function WebTools() {
  const navigate = useNavigate();
  useEffect(() => {
    const context = (document as any).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    try {
      Promise.resolve(
        context.registerTool(
          {
            name: "browse_boutique_collection",
            title: "Browse boutique collection",
            description:
              "Navigate to the storefront collection with an optional search term. Does not create an order.",
            inputSchema: {
              type: "object",
              properties: { search: { type: "string", maxLength: 100 } },
              additionalProperties: false,
            },
            annotations: { readOnlyHint: false, untrustedContentHint: false },
            async execute(input: unknown) {
              if (
                !input ||
                typeof input !== "object" ||
                Array.isArray(input) ||
                Object.keys(input).some((k) => k !== "search")
              )
                throw new Error("Expected an object with optional search");
              const search = (input as { search?: unknown }).search;
              if (
                search !== undefined &&
                (typeof search !== "string" || search.length > 100)
              )
                throw new Error("Search must be at most 100 characters");
              const path = `/shop${search ? "?search=" + encodeURIComponent(search as string) : ""}`;
              navigate(path);
              await new Promise((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(resolve)),
              );
              return { navigatedTo: path };
            },
          },
          { signal: lifecycle.signal },
        ),
      ).catch(() => {});
    } catch {}
    return () => lifecycle.abort();
  }, [navigate]);
  return null;
}
