// Shared mock Content Ideas for the idea-catalog swipe prototype.
// No persistence, no server calls.

export type CatalogIdeaSeed = {
  id: string;
  directionId: string;
  directionName: string;
  platform: string;
  format: string;
  hook: string;
  angle: string;
};

export const CATALOG_IDEA_SEEDS: CatalogIdeaSeed[] = [
  {
    id: "idea-01",
    directionId: "direction-1",
    directionName: "Weeknight Rescue",
    platform: "TikTok",
    format: "Short video",
    hook: "The 15-minute dinner I make when I’m too tired to cook",
    angle:
      "One-pan lemon chickpeas with whatever greens are in the fridge — filmed in real time, no jump cuts, with the prep done in the first ten seconds.",
  },
  {
    id: "idea-02",
    directionId: "direction-2",
    directionName: "Cook Once, Eat Twice",
    platform: "Newsletter",
    format: "Long-form post",
    hook: "The Sunday traybake that becomes three weeknight dinners",
    angle:
      "A single sheet-pan chicken feeds Monday’s tacos, Tuesday’s grain bowl, and Wednesday’s brothy noodles. Walk through the one-hour prep, then the three ten-minute finishes.",
  },
  {
    id: "idea-03",
    directionId: "direction-3",
    directionName: "Beautifully Simple",
    platform: "Instagram",
    format: "Carousel",
    hook: "Five plating tricks that make a 20-minute dinner look like a night out",
    angle:
      "Swipe through side-by-side before-and-afters: the drizzle, the herb pile, the charred lemon, the wide bowl, and the one pinch of flaky salt at the end.",
  },
  {
    id: "idea-04",
    directionId: "direction-4",
    directionName: "Kitchen Confidence",
    platform: "TikTok",
    format: "Short video",
    hook: "How to hear when your onions are actually ready",
    angle:
      "Point the mic at the pan so viewers learn the sound of raw, sweating, golden, and caramelized — no timer, no guessing. A 30-second sensory lesson they can use tonight.",
  },
  {
    id: "idea-05",
    directionId: "direction-1",
    directionName: "Weeknight Rescue",
    platform: "Instagram",
    format: "Carousel",
    hook: "Five no-cook lunches that beat the 3pm vending machine",
    angle:
      "Each slide is one assembly-line lunch built from supermarket shortcuts: jarred beans, rotisserie chicken, pre-washed greens, and a sauce she can shake in a jar.",
  },
  {
    id: "idea-06",
    directionId: "direction-2",
    directionName: "Cook Once, Eat Twice",
    platform: "TikTok",
    format: "Short video",
    hook: "I cooked one tray of chicken and got three dinners out of it",
    angle:
      "Show the full Sunday prep in a 20-second time-lapse, then hard-cut to three plated weeknight meals with a single caption naming each one. No talking, just the payoff.",
  },
  {
    id: "idea-07",
    directionId: "direction-3",
    directionName: "Beautifully Simple",
    platform: "Newsletter",
    format: "Article",
    hook: "The 20-minute dinner formula I use when I don’t want a recipe",
    angle:
      "Teach the template — a fat, an aromatic, a protein, a green, an acid, a crunch — then give six mix-and-match combinations so readers can improvise from their own fridge.",
  },
  {
    id: "idea-08",
    directionId: "direction-4",
    directionName: "Kitchen Confidence",
    platform: "Instagram",
    format: "Carousel",
    hook: "Knife skills that matter on a weeknight (and the ones that don’t)",
    angle:
      "Split the slides into “learn this first” and “skip for now”: the claw grip, a sharpening habit, and the two cuts that save real time, versus brunoise and tourné.",
  },
  {
    id: "idea-09",
    directionId: "direction-1",
    directionName: "Weeknight Rescue",
    platform: "Newsletter",
    format: "Article",
    hook: "The 6pm panic plan: a one-page rescue guide for empty-fridge nights",
    angle:
      "A printable decision tree that starts with what’s in the fridge and ends with a balanced dinner in 20 minutes. Include the five pantry backups she should never run out of.",
  },
  {
    id: "idea-10",
    directionId: "direction-3",
    directionName: "Beautifully Simple",
    platform: "Instagram",
    format: "Story",
    hook: "Rate my fridge: styling dinner from what’s already there",
    angle:
      "Use the poll and question stickers to let followers pick the bowl, the topping, and the garnish, then reveal the finished plate. A playful, low-effort series she can repeat weekly.",
  },
  {
    id: "idea-11",
    directionId: "direction-2",
    directionName: "Cook Once, Eat Twice",
    platform: "Instagram",
    format: "Carousel",
    hook: "Leftovers, but make them look intentional",
    angle:
      "Five before-and-after plate transformations that turn last night’s roast vegetables into a lunch people will actually want to eat. Each slide names the one fresh thing she adds.",
  },
  {
    id: "idea-12",
    directionId: "direction-4",
    directionName: "Kitchen Confidence",
    platform: "TikTok",
    format: "Short video",
    hook: "Salt earlier than you think: the one habit that changes home cooking",
    angle:
      "Film three versions of the same pot of beans — salted at the start, halfway, and at the end — and let the texture do the talking. One clear takeaway: season the water, not just the finished dish.",
  },
];

// Keep deck order interleaved round-robin across Content Directions, like a real
// Deck: 1, 2, 3, 4, 1, 2, 3, 4…
export const CATALOG_ROUND_ROBIN_ORDER = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
];
