// Shared mock data for the onboarding prototype. No persistence, no server calls.

export type GoalId =
  | "audience"
  | "authority"
  | "educate"
  | "entertain"
  | "community"
  | "customers";

export type Direction = {
  id: string;
  name: string;
  description: string;
};

export type Answers = {
  q1: string;
  q2: string;
  q3: string;
  q4: string;
  platforms: string[];
  otherPlatform: string;
  goal: GoalId | "";
  notes: string;
};

export const SAMPLE_CREATOR = {
  name: "Maya Chen",
  firstName: "Maya",
  email: "maya@weeknightkitchen.co",
};

export const LANGUAGES = [
  "English",
  "Spanish",
  "French",
  "German",
  "Portuguese",
  "Italian",
  "Japanese",
  "Hindi",
  "Arabic",
  "Chinese (Simplified)",
];

export const MATCHED_LANGUAGE = "English";

export const PLATFORMS = [
  "Instagram",
  "TikTok",
  "YouTube",
  "LinkedIn",
  "X",
  "Facebook",
  "Threads",
  "Pinterest",
  "Newsletter",
  "Blog",
];

export const GOALS: { id: GoalId; label: string; description: string }[] = [
  {
    id: "audience",
    label: "Building an audience",
    description: "Grow reach and a following around your work.",
  },
  {
    id: "authority",
    label: "Establishing authority",
    description: "Be seen as a trusted voice in your space.",
  },
  {
    id: "educate",
    label: "Educating",
    description: "Teach your audience something useful.",
  },
  {
    id: "entertain",
    label: "Entertaining",
    description: "Delight your audience and hold their attention.",
  },
  {
    id: "community",
    label: "Building a community",
    description: "Create belonging and conversation.",
  },
  {
    id: "customers",
    label: "Attracting customers",
    description: "Turn attention into interest in what you offer.",
  },
];

export const GOAL_LABELS: Record<GoalId, string> = {
  audience: "building an audience",
  authority: "establishing authority",
  educate: "educating",
  entertain: "entertaining",
  community: "building a community",
  customers: "attracting customers",
};

export const QUESTIONS = [
  {
    id: "q1",
    short: "Your work",
    prompt: "What do you do, and what do you want to be known for?",
    helper:
      "A sentence or two is plenty. Think about the work you want to be known for, not just your job title.",
    sample:
      "I'm a food photographer and recipe writer. I want to be known for making weeknight cooking feel effortless and beautiful.",
  },
  {
    id: "q2",
    short: "Your audience",
    prompt: "Who is the audience you want to reach?",
    helper:
      "Who are you speaking to? Think about where they are, what they worry about, and what they are trying to do.",
    sample:
      "Busy home cooks in their late 20s to 40s who want to eat well but are tired of complicated recipes and decision fatigue.",
  },
  {
    id: "q3",
    short: "Your value",
    prompt: "What value can you bring to this audience?",
    helper:
      "What will they walk away with after reading, watching, or listening to your content?",
    sample:
      "I help them get a week of dinners on the table without the 6pm panic: simple recipes, smart prep, and photos that make them actually want to cook.",
  },
  {
    id: "q4",
    short: "Your edge",
    prompt:
      "What makes you qualified or uniquely positioned to create this content?",
    helper:
      "Experience, a point of view, a story, proof — whatever makes your take unmistakably yours.",
    sample:
      "I trained as a chef and spent six years shooting cookbooks. I test every recipe on real weeknights in my own tiny kitchen before sharing it.",
  },
] as const;

export const Q5_PROMPT =
  "Where do you plan to publish your content, and what do you want to achieve?";

export const SAMPLE_ANSWERS: Answers = {
  q1: QUESTIONS[0].sample,
  q2: QUESTIONS[1].sample,
  q3: QUESTIONS[2].sample,
  q4: QUESTIONS[3].sample,
  platforms: ["Instagram", "TikTok", "Newsletter"],
  otherPlatform: "",
  goal: "audience",
  notes: "I'm launching a six-week dinner plan next spring.",
};

export const SAMPLE_DIRECTIONS: Direction[] = [
  {
    id: "direction-1",
    name: "Weeknight Rescue",
    description:
      "Fast, forgiving dinners for the 6pm scramble — one pan, ten ingredients or fewer.",
  },
  {
    id: "direction-2",
    name: "Cook Once, Eat Twice",
    description:
      "Prep-ahead plans and clever leftovers that turn one evening's cooking into two calm meals.",
  },
  {
    id: "direction-3",
    name: "Beautifully Simple",
    description:
      "Photo-led recipes and plating tips that make everyday food look as good as it tastes.",
  },
  {
    id: "direction-4",
    name: "Kitchen Confidence",
    description:
      "The small techniques that change everything: seasoning, knife skills, and knowing when food is done.",
  },
];

export const SAMPLE_IDEA = {
  directionName: "Weeknight Rescue",
  hook: "The 15-minute dinner I make when I'm too tired to cook",
  angle:
    "One-pan lemon chickpeas with whatever greens are in the fridge — filmed in real time, no jump cuts, with the prep done in the first ten seconds.",
  format: "Short video",
  platform: "TikTok",
};

const QUOTA_BY_GOAL: Record<GoalId, number> = {
  audience: 4,
  authority: 3,
  educate: 4,
  entertain: 5,
  community: 4,
  customers: 2,
};

export function platformCount(answers: Answers) {
  return answers.platforms.length + (answers.otherPlatform.trim() ? 1 : 0);
}

export function suggestedQuota(answers: Answers) {
  const base = answers.goal ? QUOTA_BY_GOAL[answers.goal] : 3;
  const count = platformCount(answers);
  if (count >= 4) return Math.min(7, base + 1);
  if (count === 1) return Math.max(1, base - 1);
  return base;
}

export function quotaReason(answers: Answers) {
  const goal = answers.goal ? GOAL_LABELS[answers.goal] : "your goal";
  const count = platformCount(answers);
  const noun = count === 1 ? "platform" : "platforms";
  return `Suggested for ${goal} across ${count} ${noun}.`;
}

export function effectiveLanguage(language: string) {
  return language === "match" ? MATCHED_LANGUAGE : language;
}

export function sampleAnswers() {
  return {
    ...SAMPLE_ANSWERS,
    platforms: [...SAMPLE_ANSWERS.platforms],
  };
}

export function sampleDirections() {
  return SAMPLE_DIRECTIONS.map((direction) => ({ ...direction }));
}

export function isQuestionsComplete(answers: Answers) {
  return (
    Boolean(answers.q1.trim()) &&
    Boolean(answers.q2.trim()) &&
    Boolean(answers.q3.trim()) &&
    Boolean(answers.q4.trim()) &&
    platformCount(answers) > 0 &&
    Boolean(answers.goal)
  );
}

export function directionsAreValid(directions: Direction[]) {
  return (
    directions.length >= 3 &&
    directions.length <= 5 &&
    directions.every(
      (direction) =>
        Boolean(direction.name.trim()) && Boolean(direction.description.trim()),
    )
  );
}

// Cumulative uploads shown in the post-onboarding Today workspace chart.
// Indexed by Content Direction order; extra directions fall back to the last tier.
export const UPLOAD_TOTALS = [24, 19, 15, 12, 9];

export function sampleUploads(directionCount: number): Record<string, unknown>[] {
  const dayCount = 30;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const series = Array.from({ length: directionCount }, (_, directionIndex) => {
    const total =
      UPLOAD_TOTALS[directionIndex] ?? UPLOAD_TOTALS[UPLOAD_TOTALS.length - 1];
    const weights = Array.from({ length: dayCount }, (_, day) => {
      const seed = directionIndex * 1.7 + day * 0.9;
      return 0.55 + 0.45 * Math.abs(Math.sin(seed + 0.8));
    });
    const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
    let running = 0;
    return weights.map((weight) => {
      running += weight;
      return Math.min(total, Math.max(0, Math.round((running / weightSum) * total)));
    });
  });

  return Array.from({ length: dayCount }, (_, dayIndex) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (dayCount - 1 - dayIndex));
    const row: Record<string, unknown> = { date };
    series.forEach((values, directionIndex) => {
      row[`direction-${directionIndex}`] = values[dayIndex];
    });
    return row;
  });
}

export function todayLabel() {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}
