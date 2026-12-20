"""
Level titles for each skill and global level.
Titles are assigned at milestone levels; the active title is the highest milestone reached.
"""

SKILL_TITLES: dict[str, dict[int, str]] = {
    "fitness": {
        1:  "Couch Archaeologist",
        5:  "Gym Tourist",
        10: "Occasionally Sweaty",
        15: "Iron Curious",
        20: "Gains in Progress",
        25: "Regular Human Athlete",
        30: "Built Different (Slightly)",
        40: "Certified Gym Rat",
        50: "Absolute Unit",
    },
    "code": {
        1:  "Hello World Survivor",
        5:  "Stack Overflow Pilgrim",
        10: "Bug Whisperer",
        15: "Semicolon Enthusiast",
        20: "Functional Human Coder",
        25: "Git Push Gang",
        30: "10x Developer (Self-Reported)",
        40: "Senior Dev Vibes",
        50: "Wizard of the Terminal",
    },
    "career": {
        1:  "LinkedIn Profile Exists",
        5:  "Resume Haver",
        10: "Networking Apprentice",
        15: "Coffee Chat Veteran",
        20: "Industry Person",
        25: "Actually Knows People",
        30: "Career Arc Unlocked",
        40: "Boardroom Material",
        50: "Main Character Energy",
    },
    "social": {
        1:  "Human, Probably",
        5:  "Texts Back Sometimes",
        10: "Certified Friend",
        15: "Social Butterfly (Rookie)",
        20: "People Person",
        25: "Magnetic Aura",
        30: "Party Anchor",
        40: "Community Pillar",
        50: "Legendary NPC Status",
    },
    "finance": {
        1:  "Budget? What Budget?",
        5:  "Knows What APR Means",
        10: "Spreadsheet Curious",
        15: "Financially Aware Human",
        20: "Debt Slayer",
        25: "Compound Interest Believer",
        30: "Portfolio Haver",
        40: "Money Moves Only",
        50: "Generational Wealth Arc",
    },
    "sleep": {
        1:  "Chronically Uncaffeinated",
        5:  "Sleep is for the Weak (Trying)",
        10: "Occasionally Rested",
        15: "7-Hour Achiever",
        20: "Circadian Rhythm? Maybe",
        25: "Consistent Sleeper",
        30: "8-Hour Enjoyer",
        40: "REM Champion",
        50: "Certified Sleeper",
    },
    "reading": {
        1:  "Bought the Book",
        5:  "Past the Introduction",
        10: "Actual Reader",
        15: "Chapter-a-Night Energy",
        20: "Book Club Ready",
        25: "Pages Consumed",
        30: "Certified Bibliophile",
        40: "Library Regular",
        50: "Reads More Than a Professor",
    },
    "nutrition": {
        1:  "Food Enjoyer",
        5:  "Occasionally Eats a Vegetable",
        10: "Macro Aware",
        15: "Meal Prepper (Aspirational)",
        20: "Functional Eater",
        25: "Kitchen Competent",
        30: "Nutrition Nerd",
        40: "Meal Prep Master",
        50: "Eats Like a Champion",
    },
}

GLOBAL_TITLES: dict[int, str] = {
    1:  "Just Spawned",
    5:  "Tutorial Complete",
    10: "Left the Starting Zone",
    15: "The Grind Begins",
    20: "Mid-Boss Energy",
    25: "Side Quest Completionist",
    30: "Main Character",
    40: "Elite Status",
    50: "Legendary",
    75: "Transcendent",
    100: "Final Form",
}


def get_skill_title(skill: str, level: int) -> str:
    """Return the highest unlocked title for a given skill level."""
    titles = SKILL_TITLES.get(skill, {})
    earned = [title for milestone, title in sorted(titles.items()) if level >= milestone]
    return earned[-1] if earned else "Unknown"


def get_global_title(level: int) -> str:
    """Return the highest unlocked global title."""
    earned = [title for milestone, title in sorted(GLOBAL_TITLES.items()) if level >= milestone]
    return earned[-1] if earned else "Just Spawned"
