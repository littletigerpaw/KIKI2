"""Industry starter templates: sample content a new business begins with, so its site and
dashboard aren't empty. Everything here is ordinary data the owner edits or deletes.

Fitness (gyms, yoga, boxing, pilates, dance, martial arts, cycling) starts with:
- classes for its style on a weekly timetable, and a 1-on-1 session,
- opening hours,
- class packs: an intro offer, 5 classes and 10 classes,
- an unlimited monthly membership,
- a liability waiver with a health question, needed for every class and membership.
"""

import uuid
from datetime import time
from typing import Literal

from sqlalchemy.orm import Session

from app.models import MemberPlan, OpeningHours, PackPlan, Service, WaiverTemplate

FitnessStyle = Literal["gym", "yoga", "boxing", "pilates", "dance", "martial_arts", "cycling"]

STYLES: dict[str, str] = {
    "gym": "Gym & strength",
    "yoga": "Yoga",
    "boxing": "Boxing & kickboxing",
    "pilates": "Pilates & barre",
    "dance": "Dance",
    "martial_arts": "Martial arts",
    "cycling": "Indoor cycling",
}

# Weekly times for the two group classes: (weekday 0 = Monday, "HH:MM").
TIMETABLE = [
    [(0, "07:00"), (0, "18:00"), (2, "07:00"), (2, "18:00"), (4, "07:00"), (5, "09:00")],
    [(1, "12:00"), (1, "18:30"), (3, "12:00"), (3, "18:30"), (6, "10:00")],
]

# (name, description, minutes, spots) per style; the last one is the 1-on-1 session.
CLASSES: dict[str, list[tuple[str, str, int, int]]] = {
    "gym": [
        ("HIIT Circuit", "Fast intervals of strength and cardio. All levels; every move has an easier option.", 45, 20),
        ("Strength Foundations", "Learn the big lifts with good form: squat, deadlift, press.", 60, 12),
        ("Personal training", "One-on-one with a coach, built around your goals.", 60, 1),
    ],
    "yoga": [
        ("Vinyasa Flow", "Breath-led movement linking pose to pose. Some yoga experience helps.", 60, 20),
        ("Gentle Yoga", "Slow, supported poses for flexibility and calm. Great for beginners.", 60, 20),
        ("Private yoga session", "One-on-one practice shaped around your body and goals.", 60, 1),
    ],
    "boxing": [
        ("Boxing Fundamentals", "Stance, footwork and combinations on the bags. Gloves available to borrow.", 60, 16),
        ("Kickboxing Conditioning", "High-energy rounds of punches, kicks and core work.", 45, 20),
        ("1-on-1 pad work", "Private session on the pads with a coach.", 45, 1),
    ],
    "pilates": [
        ("Mat Pilates", "Core strength, posture and control on the mat.", 50, 15),
        ("Barre Sculpt", "Small, precise movements at the barre. Expect the shake.", 50, 15),
        ("Private Pilates", "One-on-one session, mat or equipment.", 55, 1),
    ],
    "dance": [
        ("Beginner Hip Hop", "Learn grooves and a short routine. No experience needed.", 60, 20),
        ("Latin Dance", "Salsa and bachata basics. Come solo or with a partner.", 60, 24),
        ("Private dance lesson", "One-on-one: a routine, a wedding dance, or technique.", 60, 1),
    ],
    "martial_arts": [
        ("Fundamentals", "Core techniques and drills for new and returning students.", 60, 20),
        ("Sparring & Drills", "Partner work and controlled sparring. Some experience needed.", 60, 16),
        ("Private lesson", "One-on-one with an instructor.", 60, 1),
    ],
    "cycling": [
        ("Rhythm Ride", "A high-energy ride to the beat. Clip-in shoes available.", 45, 24),
        ("Endurance Ride", "Longer climbs and steady efforts to build stamina.", 60, 24),
        ("Bike fit & coaching", "One-on-one setup and technique session.", 30, 1),
    ],
}

DROP_IN = {"gym": 2500, "yoga": 2200, "boxing": 2800, "pilates": 3000, "dance": 2000, "martial_arts": 2500, "cycling": 2800}
PRIVATE = {"gym": 8000, "yoga": 9000, "boxing": 8000, "pilates": 9500, "dance": 8500, "martial_arts": 8000, "cycling": 5000}
UNLIMITED = {"gym": 9900, "yoga": 13900, "boxing": 15900, "pilates": 17900, "dance": 11900, "martial_arts": 14900, "cycling": 16900}

WAIVER = """I am taking part in {activity} classes and sessions at {business} of my own free will.

I understand that physical exercise carries a risk of injury, and that I should tell my instructor about any injury, illness or condition that could affect me, and stop if I feel pain, dizziness or shortness of breath.

I confirm I am in good health and able to take part, or have my doctor's approval. I accept responsibility for the risks of taking part and release {business}, its owners, staff and instructors from claims for injury or loss, except where caused by their negligence.

I agree to follow instructors' directions and the studio's rules."""


def _round(cents: float) -> int:
    """Nice prices: to the nearest dollar."""
    return int(round(cents / 100)) * 100


def seed_fitness(session: Session, business_id: uuid.UUID, business_name: str, style: str | None) -> None:
    style = style if style in STYLES else "gym"
    drop_in = DROP_IN[style]
    for i, (name, description, minutes, spots) in enumerate(CLASSES[style]):
        private = spots == 1
        times = [] if private else [{"weekday": d, "start": t, "instructor_id": None} for d, t in TIMETABLE[i]]
        session.add(Service(business_id=business_id, name=name, description=description, duration_minutes=minutes,
                            buffer_minutes=15 if private else 0, price_cents=PRIVATE[style] if private else drop_in, capacity=spots,
                            class_times=times))
    for weekday in range(7):  # Mon to Fri 6am to 9pm, weekends 8am to 2pm
        opens, closes = (time(6), time(21)) if weekday < 5 else (time(8), time(14))
        session.add(OpeningHours(business_id=business_id, weekday=weekday, opens=opens, closes=closes))

    all_classes = [{"kind": "service", "id": None}]
    session.add_all([
        PackPlan(business_id=business_id, name="Intro offer: 3 classes", position=0, credits=3, price_cents=_round(drop_in * 3 * 0.6),
                 expires_days=30, applies_to=all_classes, description="New here? Try us out: 3 classes to use in your first month."),
        PackPlan(business_id=business_id, name="5-class pack", position=1, credits=5, price_cents=_round(drop_in * 5 * 0.9),
                 expires_days=90, applies_to=all_classes, description="Five classes to use within 3 months."),
        PackPlan(business_id=business_id, name="10-class pack", position=2, credits=10, price_cents=_round(drop_in * 10 * 0.8),
                 expires_days=180, applies_to=all_classes, description="Our best value per class. Use within 6 months."),
    ])
    session.add(MemberPlan(business_id=business_id, name="Unlimited monthly", price_cents=UNLIMITED[style], interval="month",
                           description="Come as often as you like. Cancel anytime.",
                           perks=["Unlimited classes", "Book up to 2 weeks ahead", "10% off in the shop"]))
    session.add(WaiverTemplate(
        business_id=business_id, name="Liability waiver", kind="waiver", ask_age=True,
        body=WAIVER.format(activity=STYLES[style].lower(), business=business_name),
        questions=[
            {"id": "health", "label": "Any injuries, health conditions or pregnancy we should know about?", "type": "long_text", "required": False, "options": []},
            {"id": "emergency", "label": "Emergency contact (name and phone)", "type": "text", "required": True, "options": []},
        ],
        applies_to=[{"kind": "service", "id": None}, {"kind": "plan", "id": None}],
    ))


def seed(session: Session, business_id: uuid.UUID, business_name: str, industry: str, style: str | None = None) -> None:
    """Adds the industry's starter content (nothing for industries without a template)."""
    if industry == "fitness":
        seed_fitness(session, business_id, business_name, style)
