export const PRODUCT_STATUS_OPTIONS = [
  { value: "published", label: "Live on Store (Visible to Customers)" },
  { value: "draft", label: "Draft (Hidden from Customers)" },
  { value: "archived", label: "Archived (Discontinued)" },
] as const;

export function getProductStatusDisplay(status?: string | null): {
  badge: string;
  description: string;
  badgeClass: string;
} {
  switch (status) {
    case "published":
      return {
        badge: "Live on Store",
        description: "Visible to customers in the shop",
        badgeClass: "bg-ivory border-champagne text-obsidian font-semibold",
      };
    case "archived":
      return {
        badge: "Archived",
        description: "Removed from storefront listings",
        badgeClass: "bg-beige/60 border-beige text-muted",
      };
    default:
      return {
        badge: "Draft (Hidden)",
        description: "Saved privately, not shown in shop yet",
        badgeClass: "bg-dustyrose/20 border-dustyrose text-obsidian",
      };
  }
}
