// Static clinic content (pillars, articles, practices). Bookable services also live in the
// Supabase `services` table — keep ids in sync with supabase/migrations/003_seed.sql.
const IMG = new URL("../img/", import.meta.url).href;
export const img = (name) => IMG + name + ".jpg";

export const PILLARS = [
  {
    id: "mind",
    letter: "M",
    name: "Mind Wellness",
    triad: "Mind",
    triadDesc: "Stress & emotional balance",
    tag: "Find peace. Live better.",
    short: "Stress, sleep and emotional balance.",
    about:
      "Guided sessions with our psychologists and mindfulness coaches to quiet the noise, rest deeper and respond to life with calm.",
  },
  {
    id: "body",
    letter: "B",
    name: "Body Wellness",
    triad: "Body",
    triadDesc: "Nutrition & preventive care",
    tag: "Fuel well. Feel great.",
    short: "Nutrition, weight and metabolic care.",
    about:
      "Personalised nutrition and preventive care plans that work with your routine, your culture and your goals.",
  },
  {
    id: "aesthetic",
    letter: "S",
    name: "Aesthetic Wellness",
    triad: "Soul",
    triadDesc: "Aesthetic care & self-love",
    tag: "Enhance naturally.",
    short: "Skin, anti-ageing and self-care.",
    about:
      "Gentle, evidence-based treatments that restore your natural glow. Confidence and self-love, never a mask.",
  },
];

// Default services (used in demo mode and as the seed for Supabase)
export const SERVICES = [
  {
    id: "mind-stress",
    pillar: "mind",
    name: "Stress & Anxiety Management",
    meta: "6 sessions · 50 min",
    duration_min: 50,
    sort: 1,
  },
  {
    id: "mind-sleep",
    pillar: "mind",
    name: "Sleep & Lifestyle Guidance",
    meta: "4 sessions · 45 min",
    duration_min: 45,
    sort: 2,
  },
  {
    id: "mind-mindfulness",
    pillar: "mind",
    name: "Mindfulness Therapy",
    meta: "8 sessions · 40 min",
    duration_min: 40,
    sort: 3,
  },
  {
    id: "mind-meditation",
    pillar: "mind",
    name: "Consciousness & Meditation",
    meta: "10 sessions · 45 min",
    duration_min: 45,
    sort: 4,
  },
  {
    id: "mind-breathwork",
    pillar: "mind",
    name: "Breathwork & Pranayama",
    meta: "6 sessions · 30 min",
    duration_min: 30,
    sort: 5,
  },
  {
    id: "body-nutrition",
    pillar: "body",
    name: "Nutrition Counselling",
    meta: "1:1 plan · 45 min",
    duration_min: 45,
    sort: 1,
  },
  {
    id: "body-weight",
    pillar: "body",
    name: "Weight Management",
    meta: "12-week program",
    duration_min: 45,
    sort: 2,
  },
  {
    id: "body-metabolic",
    pillar: "body",
    name: "Metabolic Health",
    meta: "Assessment · 60 min",
    duration_min: 60,
    sort: 3,
  },
  {
    id: "aes-skin",
    pillar: "aesthetic",
    name: "Skin Rejuvenation",
    meta: "Session · 60 min",
    duration_min: 60,
    sort: 1,
  },
  {
    id: "aes-antiageing",
    pillar: "aesthetic",
    name: "Anti-Ageing Treatments",
    meta: "Consult · 30 min",
    duration_min: 30,
    sort: 2,
  },
  {
    id: "aes-skincare",
    pillar: "aesthetic",
    name: "Personalised Skincare",
    meta: "Plan · 40 min",
    duration_min: 40,
    sort: 3,
  },
  {
    id: "free-demo-week",
    is_free: true,
    pillar: "general",
    name: "Free 7-Day Demo Week",
    meta: "Free · starts with a consultation",
    duration_min: 45,
    sort: 90,
  },
  {
    id: "free-consult",
    is_free: true,
    pillar: "general",
    name: "Free Expert Consultation (20 min)",
    meta: "Free · 20 min call",
    duration_min: 20,
    sort: 91,
  },
].map((s) => ({ active: true, is_free: false, ...s }));

// Free services: anyone can book one; everything else is for active members
export const isFree = (s) => (s?.is_free ?? s?.pillar === "general") === true;

export const ARTICLES = [
  {
    cat: "MIND",
    title: "5 Simple Tips for Stress Relief",
    read: "4 min read",
    img: "art-stress",
    lede: "Four counts in, six counts out. A longer exhale tells your nervous system it is safe.",
    body: [
      "Stress rarely announces itself. It shows up as a tight jaw, shallow breath, or a restless 3am mind.",
      "Start with your breath: four counts in, six counts out, for two minutes. A longer exhale tells your nervous system it is safe.",
      "Then protect small rituals: a screen-free morning, a ten-minute walk, a consistent bedtime. Calm is built, not found.",
    ],
  },
  {
    cat: "BODY",
    title: "Nutrition for Lasting Energy",
    read: "5 min read",
    img: "art-nutrition",
    lede: "Energy crashes usually trace back to the plate. Pair every carb with protein or healthy fat.",
    body: [
      "Energy crashes usually trace back to the plate. Pair every carbohydrate with protein or healthy fat to slow the spike.",
      "Eat the rainbow. Colourful vegetables bring the micronutrients your cells need to produce energy.",
      "And drink water before you reach for coffee. Mild dehydration often feels like fatigue.",
    ],
  },
  {
    cat: "AESTHETIC",
    title: "Skincare Tips for Healthy Glow",
    read: "3 min read",
    img: "art-skin",
    lede: "Cleanse, moisturise, protect. Sunscreen every day is the most effective anti-ageing step.",
    body: [
      "Glowing skin begins with a simple, consistent routine: cleanse, moisturise, protect.",
      "Sunscreen every day, even indoors, is the single most effective anti-ageing step.",
      "Sleep, hydration and stress management show up on your face too. Wellness is never skin-deep.",
    ],
  },
  {
    cat: "CONSCIOUSNESS",
    title: "The Art of Being Present",
    read: "6 min read",
    img: "art-present",
    lede: "Feel your feet on the floor, notice three sounds, follow one breath. You have returned to now.",
    body: [
      "Most of our day is spent somewhere else, replaying yesterday or rehearsing tomorrow. Consciousness begins the moment you notice that.",
      "Try a one-minute anchor: feel your feet on the floor, notice three sounds, and follow one full breath. You have just returned to now.",
      "Practised daily, presence lowers reactivity, sharpens focus and makes ordinary moments feel full again.",
    ],
  },
  {
    cat: "CONSCIOUSNESS",
    title: "Journaling for Self-Awareness",
    read: "4 min read",
    img: "mind",
    lede: "Writing slows thought down enough to see it clearly.",
    body: [
      "Writing slows thought down enough to see it clearly. Patterns you cannot notice in your head become obvious on paper.",
      "Each evening, answer three questions: What drained me today? What gave me energy? What am I avoiding?",
      "Within a few weeks you will start choosing your responses instead of repeating your reactions.",
    ],
  },
  {
    cat: "BODY",
    title: "Conscious Eating: Slow Down to Heal",
    read: "5 min read",
    img: "body",
    lede: "Digestion begins in the mind.",
    body: [
      "Digestion begins in the mind. Eating while scrolling or rushing keeps the body in stress mode and blunts fullness signals.",
      "Put the phone away, take three breaths before the first bite and chew each mouthful fully. Notice taste, texture and when you feel 80% full.",
      "Many of our clients find portion control becomes effortless once meals become moments of awareness.",
    ],
  },
  {
    cat: "MIND",
    title: "Gratitude Rewires the Brain",
    read: "3 min read",
    img: "aesthetic",
    lede: "Consistent gratitude shifts attention from threat toward safety.",
    body: [
      "Gratitude is not just a pleasant feeling. Consistent practice shifts attention away from threat and toward safety.",
      'Write down three specific things each morning. Specific beats general: "the warm chai with my mother" rather than "family".',
      "Over time the mind begins scanning for the good on its own.",
    ],
  },
];

export const CONSCIOUS = [
  [
    "Present-moment awareness",
    "Short daily anchors that bring the mind back to now.",
  ],
  [
    "Breath & pranayama",
    "Ancient breathing techniques to steady the nervous system.",
  ],
  [
    "Self-inquiry & journaling",
    "Understand your patterns before they decide for you.",
  ],
  [
    "Conscious eating",
    "Slow, attentive meals that heal digestion and cravings.",
  ],
  ["Gratitude practice", "Train attention toward what is already good."],
  [
    "Digital mindfulness",
    "Healthy boundaries with screens for a quieter mind.",
  ],
];

export const JOURNEY = [
  [
    "Discover",
    "Understand your unique wellness goals in a relaxed first conversation.",
  ],
  [
    "Assess",
    "Get a personalised plan from a team that looks at the whole you.",
  ],
  [
    "Transform",
    "Experience lasting change with guided sessions and weekly check-ins.",
  ],
  ["Maintain", "Stay on track with ongoing support from your care team."],
];

export const INCLUDES = [
  "Unlimited expert consultations: mind, body & aesthetic",
  "Personalised nutrition plan, updated monthly",
  "Weekly guided meditation & consciousness sessions",
  "Monthly skin check with our aesthetic physician",
  "Progress tracking + chat with your care team",
  "15% off all in-clinic treatments",
];
export const VALUES = [
  "Holistic Care",
  "Expert Guidance",
  "Personalised Approach",
  "Compassionate Care",
];

// Default weekly timetable (weekday 1=Mon … 6=Sat). Seeded into Supabase `availability_rules`.
export const DEFAULT_SLOTS = [
  "10:00",
  "11:30",
  "13:00",
  "15:00",
  "16:30",
  "18:00",
];
export const DEFAULT_CAPACITY = 2;
