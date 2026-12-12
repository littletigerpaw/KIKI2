"""Industry starter templates: sample content a new business begins with, so its site and
dashboard aren't empty. Everything here is ordinary data the owner edits or deletes.

Each industry with a template starts with sample services, packs, plans, forms, events or
rentals (see TEMPLATES below; STARTER_NOTES says what each gets). Some have styles: a
nightclub and a comedy club start differently.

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

from app.profiles import KINDS as PROFILE_KINDS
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


def seed(session: Session, business_id: uuid.UUID, business_name: str, industry: str, style: str | None = None, tz: str = "America/Chicago") -> None:
    """Adds the industry's starter content (nothing for industries without a template)."""
    if industry == "fitness":
        seed_fitness(session, business_id, business_name, style)
        return
    options = TEMPLATES.get(industry)
    if options:
        template = options.get(style or "") or options.get("") or next(iter(options.values()))
        seed_template(session, business_id, business_name, tz, template)


# ---------- More industries: one data-driven template each (some with styles) ----------
#
# A template can have:
#   services: (name, description, minutes, price_cents, spots, weekly times or None)
#             1 spot = an appointment; more = a group class (with weekly times: on a timetable)
#   hours:    a preset from HOURS
#   packs:    (name, credits, price_cents, expires_days, description), good for any service
#   plans:    (name, price_cents, "month" | "year", description, perks)
#   waiver:   (name, "waiver" | "intake", body, questions, what it's for: ["service", "plan", "event", "rental"], ask_age)
#   events:   (name, summary, category, minutes, min_age, [(ticket, price_cents, limit)], weekday, "HH:MM", capacity)
#             with a date every week for the next 4 weeks
#   rentals:  (name, category, description, "hour" | "day" | "night", price_cents, units, min, max, deposit_cents,
#              "pickup HH:MM", "return HH:MM", cancel_hours)

HOURS: dict[str, list[tuple[list[int], str, str]]] = {
    "office": [([0, 1, 2, 3, 4], "08:00", "17:00")],
    "shop": [([0, 1, 2, 3, 4, 5], "09:00", "18:00")],
    "salon": [([1, 2, 3, 4], "10:00", "19:00"), ([5], "09:00", "17:00")],
    "studio": [([1, 2, 3, 4, 5], "12:00", "20:00")],
    "evenings": [([3, 4, 5], "21:00", "02:00")],  # past midnight: Thursday to Saturday nights, until 2am
    "bar": [([1, 2, 3, 4, 5, 6], "16:00", "00:00")],
    "lessons": [([0, 1, 2, 3, 4], "14:00", "20:00"), ([5], "09:00", "15:00")],
    "daily": [([0, 1, 2, 3, 4, 5, 6], "08:00", "20:00")],
    "kids": [([0, 1, 2, 3, 4], "09:00", "18:00"), ([5, 6], "09:00", "17:00")],
}

ANY_SERVICE = [{"kind": "service", "id": None}]

_LIABILITY = """I am taking part in activities at {business} of my own free will, and I understand they carry some risk of injury.

I confirm I am able to take part, and I will follow the staff's directions. I accept responsibility for the risks of taking part and release {business}, its owners and staff from claims for injury or loss, except where caused by their negligence."""

_EMERGENCY = {"id": "emergency", "label": "Emergency contact (name and phone)", "type": "text", "required": True, "options": []}

# Pet sizes, from the pet profile (services price by them).
SIZES: list[str] = next(f[3] for f in PROFILE_KINDS["pet"]["fields"] if f[0] == "size")

TEMPLATES: dict[str, dict[str, dict]] = {
    "nightlife": {
        "nightclub": {
            "hours": "evenings",
            "events": [("Friday Night", "Resident DJs all night. Dress to impress.", "nightlife", 300, 21,
                        [("General admission", 2000, None), ("VIP table", 10000, 6, {"guests": 6, "min_spend_cents": 30000, "description": "Bottle service, reserved all night"})], 4, "22:00", 300),
                       ("Saturday Sessions", "Guest DJ, full production, late finish.", "nightlife", 300, 21,
                        [("Early bird", 1500, 100), ("General admission", 2500, None), ("VIP table", 10000, 6, {"guests": 6, "min_spend_cents": 40000, "description": "Bottle service, reserved all night"})], 5, "22:00", 300)],
            "plans": [("VIP membership", 4900, "month", "Skip the line every night and bring a friend free once a month.",
                       ["Skip the line", "Free entry before midnight", "+1 free once a month", "10% off tables"])],
        },
        "bar": {
            "hours": "bar",
            "events": [("Trivia Night", "Teams of up to 6. Prizes for the top three.", "community", 120, 21, [("Team entry", 1000, None)], 2, "20:00", 30),
                       ("Live Music Saturdays", "Local bands on the patio.", "music", 180, 21, [("Entry", 1000, None)], 5, "20:30", 120)],
            "plans": [("Regulars club", 1900, "month", "For our regulars.", ["Happy hour prices all night", "Free trivia entry", "Members-only tastings"])],
        },
        "live_music": {
            "hours": "evenings",
            "events": [("Live: Headline Show", "An evening with this month's headliner plus support.", "music", 180, 18,
                        [("General admission", 2500, None), ("Balcony seat", 4000, 40)], 5, "20:00", 250),
                       ("Open Mic Thursday", "Sign up at the door. All styles welcome.", "music", 180, None, [("Entry", 500, None)], 3, "19:30", 80)],
            "plans": [("Season pass", 19900, "year", "Every regular show for a year.", ["Free entry to regular shows", "Presale access", "Member-only shows"])],
        },
        "comedy": {
            "hours": "evenings",
            "events": [("Stand-up Showcase", "Four of the best comics working today.", "other", 90, 18,
                        [("General admission", 2000, None), ("Front row", 3500, 20)], 4, "20:00", 120),
                       ("New Material Night", "Comics test their newest jokes. Anything can happen.", "other", 90, 18, [("Entry", 1000, None)], 2, "20:00", 80)],
            "plans": [("Comedy club pass", 2900, "month", "Laugh more for less.", ["Two free shows a month", "Presale access", "Bring a friend half price"])],
        },
    },
    "wellness": {
        "": {
            "hours": "salon",
            "services": [("Swedish massage (60 min)", "Relaxing full-body massage with light to medium pressure.", 60, 9500, 1, None),
                         ("Deep tissue massage (60 min)", "Firm pressure to release knots and tension.", 60, 11000, 1, None),
                         ("Massage (90 min)", "Our longest massage, your choice of pressure.", 90, 14500, 1, None),
                         ("Couples massage (60 min)", "Side by side in our couples suite, two therapists. Price per person.", 60, 9500, 1, None, {"staff_needed": 2}),
                         ("Signature facial", "Cleanse, exfoliate, mask and massage, matched to your skin.", 60, 10500, 1, None),
                         ("Restorative yoga & sound bath", "Slow stretching followed by a gong sound bath.", 75, 3500, 12, [(2, "19:00"), (6, "10:00")])],
            "add_ons": [("Hot stones", 2000, 15), ("Aromatherapy", 1000, 0), ("Scalp massage", 1500, 15)],
            "rooms": [("Massage room 1", "massage", "couples"), ("Massage room 2", "massage", "couples"), ("Couples suite", "couples"), ("Facial room", "facial")],
            "packs": [("3 massages", 3, 27000, 180, "Three 60-minute massages, use within 6 months."),
                      ("5 visits", 5, 45000, 365, "Five 60-minute treatments, use within a year.")],
            "plans": [("Monthly massage membership", 7900, "month", "One 60-minute massage every month.", ["One massage a month", "15% off extra visits", "10% off products"])],
            "waiver": ("Health intake form", "intake", "Please tell us about your health so we can treat you safely. Your answers are private.",
                       [{"id": "conditions", "label": "Any injuries, conditions, allergies or pregnancy?", "type": "long_text", "required": False, "options": []},
                        {"id": "pressure", "label": "Preferred pressure", "type": "choice", "required": False, "options": ["Light", "Medium", "Firm"]},
                        {"id": "focus", "label": "Areas to focus on or avoid", "type": "text", "required": False, "options": []}],
                       ["service"], False),
        },
    },
    "pets": {
        "": {
            "hours": "shop",
            "services": [("Bath & brush", "Shampoo, blow-dry, brush-out, ears and nails.", 60, 4500, 1, None,
                          {"size_options": [(SIZES[0], 4500, 45), (SIZES[1], 5500, 60), (SIZES[2], 6500, 75), (SIZES[3], 8000, 90)]}),
                         ("Full groom", "Bath plus a full haircut in the style you choose.", 120, 8500, 1, None,
                          {"size_options": [(SIZES[0], 7500, 90), (SIZES[1], 8500, 120), (SIZES[2], 10500, 150), (SIZES[3], 12500, 180)]}),
                         ("Nail trim", "Quick nail trim and file. Walk-ins welcome too.", 15, 1500, 1, None),
                         ("Doggy daycare (full day)", "Supervised play in small groups, with rest time.", 540, 3800, 15, None)],
            "rentals": [("Dog boarding (standard suite)", "Boarding", "A private suite, two walks a day, playtime and lots of love. Bring their food.",
                         "night", 5500, 8, 1, 30, 0, "08:00", "17:00", 72, "boarding"),
                        ("Cat boarding (condo)", "Boarding", "A quiet multi-level condo away from the dogs.", "night", 3500, 4, 1, 30, 0, "08:00", "17:00", 72, "boarding")],
            "packs": [("10 days of daycare", 10, 34000, 180, "Ten full days of daycare, use within 6 months."),
                      ("5 baths", 5, 20000, 365, "Five bath & brush visits, use within a year.")],
            "plans": [("Grooming club", 6900, "month", "A bath every month and a full groom every quarter.", ["Monthly bath & brush", "Free nail trims", "10% off products"])],
            "waiver": ("Pet care agreement", "waiver",
                       "I confirm my pet is in good health and up to date on vaccinations (rabies, distemper/parvo, bordetella). I understand that grooming and group play carry some risk, and I authorize {business} to get emergency veterinary care for my pet at my cost if needed.",
                       [{"id": "pet", "label": "Pet's name, breed and age", "type": "text", "required": True, "options": []},
                        {"id": "vaccines", "label": "Vaccinations up to date?", "type": "yes_no", "required": True, "options": []},
                        {"id": "vet", "label": "Vet's name and phone", "type": "text", "required": True, "options": []},
                        {"id": "notes", "label": "Behavior, allergies or health notes", "type": "long_text", "required": False, "options": []}],
                       ["service", "plan"], False),
        },
    },
    "home_services": {
        "cleaning": {
            "at_customer": True,  # we come to you
            "hours": "office",
            "services": [("Standard clean", "Kitchen, bathrooms, dusting, floors. Up to 2 bedrooms.", 180, 14000, 1, None),
                         ("Deep clean", "Everything in a standard clean plus inside appliances, baseboards and cabinets.", 300, 26000, 1, None),
                         ("Move-out clean", "A top-to-bottom clean for an empty home.", 360, 32000, 1, None)],
            "packs": [("4 standard cleans", 4, 50400, 120, "Four standard cleans, use within 4 months (save 10%).")],
            "plans": [("Every-two-weeks clean", 26000, "month", "A standard clean every other week, same cleaner each time.", ["2 cleans a month", "Same cleaner", "Priority scheduling"])],
        },
        "landscaping": {
            "at_customer": True,  # we come to you
            "hours": "office",
            "services": [("Free estimate", "We visit, measure and send you a quote.", 30, 0, 1, None),
                         ("Lawn mowing", "Mow, edge and blow, for a typical yard.", 60, 5500, 1, None),
                         ("Yard cleanup", "Leaves, weeds, trimming and haul-away.", 180, 22000, 1, None)],
            "plans": [("Weekly lawn care", 19900, "month", "Mowing every week in season.", ["Weekly mow, edge and blow", "Free spring cleanup", "Priority booking"])],
        },
        "handyman": {
            "at_customer": True,  # we come to you
            "hours": "office",
            "services": [("Free estimate", "We take a look and send you a quote.", 30, 0, 1, None),
                         ("Handyman (1 hour)", "Repairs, mounting, assembly. Materials billed separately.", 60, 9000, 1, None),
                         ("Handyman (half day)", "Four hours for a list of jobs.", 240, 32000, 1, None)],
        },
        "trades": {
            "at_customer": True,  # we come to you
            "hours": "office",
            "services": [("Service call", "We diagnose the problem; the fee goes toward the repair.", 60, 8900, 1, None),
                         ("Free estimate (bigger jobs)", "Remodels, replacements and installs: we visit and send a quote.", 45, 0, 1, None),
                         ("Annual safety inspection", "A full check of your system with a written report.", 90, 14900, 1, None)],
            "plans": [("Home protection plan", 14900, "year", "Yearly inspection and priority service.", ["Annual inspection", "No service-call fee", "15% off repairs", "Priority scheduling"])],
        },
    },
    "education": {
        "music": {
            "hours": "lessons",
            "services": [("Private lesson (30 min)", "One-on-one lesson on your instrument or voice.", 30, 3500, 1, None),
                         ("Private lesson (60 min)", "One-on-one, for more advanced students.", 60, 6500, 1, None),
                         ("Group beginner class", "Learn the basics together. Instruments provided.", 60, 2500, 8, [(1, "17:00"), (5, "10:00")])],
            "packs": [("4 lessons (30 min)", 4, 13000, 60, "Four 30-minute lessons, use within 2 months."),
                      ("10 lessons (30 min)", 10, 30000, 150, "Ten 30-minute lessons, use within 5 months.")],
        },
        "tutoring": {
            "hours": "lessons",
            "services": [("Tutoring session (60 min)", "One-on-one help with homework, a subject or a test.", 60, 6000, 1, None),
                         ("Test prep (90 min)", "Strategy and practice for SAT, ACT and other exams.", 90, 9000, 1, None),
                         ("Study group", "Small-group homework help, all subjects.", 90, 2500, 6, [(0, "16:00"), (2, "16:00")])],
            "packs": [("5 sessions", 5, 27500, 90, "Five 60-minute sessions, use within 3 months."),
                      ("10 sessions", 10, 50000, 180, "Ten 60-minute sessions, use within 6 months.")],
        },
        "art": {
            "hours": "studio",
            "services": [("Beginner painting class", "Paint a finished piece in one evening. All supplies included.", 120, 4500, 12, [(3, "18:30"), (5, "14:00")]),
                         ("Pottery wheel class", "Learn to throw on the wheel. Firing and glazing included.", 120, 6500, 8, [(2, "18:30"), (6, "11:00")]),
                         ("Private art lesson", "One-on-one in the medium of your choice.", 60, 7000, 1, None)],
            "packs": [("4 classes", 4, 16000, 90, "Four classes, use within 3 months.")],
        },
        "swim": {
            "hours": "lessons",
            "services": [("Private swim lesson (30 min)", "One-on-one, any age and level.", 30, 4500, 1, None),
                         ("Kids group lesson", "Small groups by level, ages 4 to 12.", 30, 2200, 6, [(1, "16:30"), (3, "16:30"), (5, "09:30")]),
                         ("Adult learn-to-swim", "Never too late. Small, patient groups.", 45, 2800, 6, [(2, "19:00")])],
            "packs": [("8 group lessons", 8, 16000, 90, "Eight group lessons, use within 3 months.")],
        },
    },
    "auto": {
        "": {
            "hours": "shop",
            "services": [("Oil change", "Synthetic blend oil and filter, plus a free inspection.", 45, 5900, 1, None),
                         ("Tire rotation & balance", "Rotate and balance all four tires.", 45, 4900, 1, None),
                         ("Diagnostic check", "We find what that warning light means. Fee goes toward the repair.", 60, 9900, 1, None),
                         ("Express wash", "Exterior wash and dry.", 15, 1500, 1, None),
                         ("Full detail", "Inside and out: shampoo, polish, wax, engine bay.", 240, 22000, 1, None)],
            "packs": [("5 express washes", 5, 6000, 180, "Five express washes, use within 6 months.")],
            "plans": [("Unlimited wash club", 2900, "month", "Wash as often as you like.", ["Unlimited express washes", "10% off details", "Free tire pressure check"])],
        },
    },
    "stays": {
        "": {
            "hours": "daily",
            "rentals": [("Queen room", "Rooms", "Cozy room with a queen bed, private bathroom and breakfast.", "night", 12900, 4, 1, 14, 0, "15:00", "11:00", 48, "lodging",
                         {"weekend_price_cents": 14900, "seasons": [{"name": "Summer", "start": "06-01", "end": "08-31", "price_cents": 15900}], "max_guests": 2}),
                        ("King suite", "Rooms", "Spacious suite with a king bed, sitting area and garden view.", "night", 18900, 2, 1, 14, 0, "15:00", "11:00", 72, "lodging",
                         {"weekend_price_cents": 21900, "seasons": [{"name": "Summer", "start": "06-01", "end": "08-31", "price_cents": 22900}], "max_guests": 2}),
                        ("Garden cottage", "Cottages", "Private cottage for up to 4 with a kitchen and patio.", "night", 24900, 1, 2, 14, 20000, "16:00", "10:00", 168, "lodging",
                         {"weekend_price_cents": 27900, "cleaning_fee_cents": 7500, "max_guests": 4})],
            "waiver": ("House rules", "waiver",
                       "I agree to the house rules of {business}: no smoking indoors, quiet hours from 10pm to 8am, no parties, and pets only where allowed. I am responsible for any damage during my stay.",
                       [{"id": "arrival", "label": "Expected arrival time", "type": "text", "required": False, "options": []},
                        {"id": "guests", "label": "Names of everyone staying", "type": "long_text", "required": False, "options": []}],
                       ["rental"], True),
        },
    },
    "creative": {
        "": {
            "hours": "studio",
            "services": [("Mini session (20 min)", "Quick portraits, 10 edited photos.", 20, 15000, 1, None),
                         ("Portrait session (1 hour)", "Individuals, couples or families. 30 edited photos.", 60, 35000, 1, None),
                         ("Headshots", "Professional headshots, 5 retouched images.", 30, 20000, 1, None),
                         ("Free consultation", "Planning a wedding or event? Let's talk about your day.", 30, 0, 1, None)],
            "waiver": ("Photo release", "waiver",
                       "I allow {business} to take photographs of me (and anyone I'm booking for) during this session, and to use selected images in its portfolio and marketing. I can ask for any image not to be used by emailing {business}.",
                       [{"id": "ok_social", "label": "OK to share photos on social media?", "type": "yes_no", "required": True, "options": []}],
                       ["service"], False),
        },
    },
    "tattoo": {
        "": {
            "hours": "studio",
            "services": [("Free consultation", "Talk through your idea, placement and price with an artist.", 20, 0, 1, None),
                         ("Small tattoo (up to 2 hours)", "Small to medium pieces. Deposit goes toward the final price.", 120, 10000, 1, None),
                         ("Half-day session", "Larger pieces and sleeves, about 4 hours.", 240, 50000, 1, None),
                         ("Ear or nose piercing", "Includes titanium jewelry and aftercare.", 20, 4500, 1, None)],
            "waiver": ("Consent & release", "waiver",
                       "I am 18 or older (or have a parent or guardian with me where the law allows), I am not under the influence of alcohol or drugs, and I have told my artist about any medical conditions. I understand tattoos and piercings are permanent, carry a risk of infection if aftercare isn't followed, and I release {business} and its artists from claims except where caused by their negligence.",
                       [{"id": "medical", "label": "Allergies, skin conditions, blood thinners, diabetes or pregnancy?", "type": "long_text", "required": False, "options": []},
                        {"id": "id", "label": "Photo ID type and number (checked at the studio)", "type": "text", "required": True, "options": []}],
                       ["service"], True),
        },
    },
    "kids": {
        "": {
            "add_ons": [("Pizza for the group", 6000, 0), ("Goody bags (per 10)", 3000, 0), ("Extra 30 minutes", 7500, 30)],
            "rooms": [("Party room 1", "party"), ("Party room 2", "party")],
            "hours": "kids",
            "services": [("Birthday party package", "2 hours in a private party room with a host and games. Price includes 10 kids; add more and pizza when you book.", 120, 35000, 1, None,
                          {"party": (10, 1500, 25), "deposit": 10000}),
                         ("Open play", "Drop in and play. Grown-ups stay with kids under 6.", 90, 1500, 30, [(0, "10:00"), (2, "10:00"), (4, "10:00"), (5, "10:00"), (6, "13:00")]),
                         ("After-school club", "Games, crafts and homework time, ages 5 to 11.", 150, 3500, 20, [(0, "15:30"), (1, "15:30"), (2, "15:30"), (3, "15:30"), (4, "15:30")])],
            "packs": [("10 open play visits", 10, 12000, 180, "Ten open play visits, use within 6 months.")],
            "plans": [("Family membership", 5900, "month", "Unlimited open play for the whole family.", ["Unlimited open play", "10% off parties", "Member events"])],
            "events": [("Holiday Camp Day", "A full day of games, crafts and outdoor play, ages 5 to 11. Bring a packed lunch.", "class", 420, None,
                        [("Camper", 6000, None), ("Sibling", 5000, None)], 0, "09:00", 30)],
            "waiver": ("Parent consent & medical form", "waiver", _LIABILITY + "\n\nAs the parent or guardian, I agree to this for my child and authorize staff to get emergency medical care if I can't be reached.",
                       [{"id": "child", "label": "Child's name and age", "type": "text", "required": True, "options": []},
                        {"id": "allergies", "label": "Allergies or medical needs", "type": "long_text", "required": False, "options": []},
                        {"id": "pickup", "label": "Who can pick up your child?", "type": "text", "required": True, "options": []}, _EMERGENCY],
                       ["service", "plan", "event"], False),
        },
    },
}

# Industries with a style picker (shown when creating the business): style -> label.
INDUSTRY_STYLES: dict[str, dict[str, str]] = {
    "fitness": STYLES,
    "nightlife": {"nightclub": "Nightclub", "bar": "Bar & lounge", "live_music": "Live music venue", "comedy": "Comedy club"},
    "home_services": {"cleaning": "Cleaning", "landscaping": "Landscaping & lawn", "handyman": "Handyman", "trades": "Plumbing, electrical & HVAC"},
    "education": {"music": "Music lessons", "tutoring": "Tutoring & test prep", "art": "Art & pottery", "swim": "Swim school"},
}

# What the starter gives them, shown when creating the business.
STARTER_NOTES: dict[str, str] = {
    "fitness": "Sample classes on a weekly timetable, class packs, a monthly membership and a waiver.",
    "nightlife": "Weekly event nights with ticket types (including VIP tables) for the next 4 weeks, and a membership.",
    "wellness": "Massages and facials, a weekly sound bath class, visit packs, a monthly membership and a health intake form.",
    "pets": "Grooming services, doggy daycare, daycare and bath packs, a grooming club and a pet care agreement.",
    "home_services": "Your main services (with free estimates where it fits) and a recurring plan. Send quotes from Invoices.",
    "education": "Private lessons, a group class on a weekly timetable, and lesson packs.",
    "auto": "Common services, wash packs and an unlimited wash club.",
    "stays": "Rooms and a cottage to book by the night, and house rules guests agree to.",
    "creative": "Session types, a free consultation and a photo release form.",
    "tattoo": "Consultations, tattoo sessions, piercings and a consent form.",
    "kids": "A party package, open play and after-school club on a timetable, a camp day, a family membership and a parent consent form.",
}


def _time(t: str) -> time:
    return time.fromisoformat(t)


def seed_template(session: Session, business_id: uuid.UUID, business_name: str, tz: str, t: dict) -> None:
    from datetime import UTC, datetime, timedelta
    from zoneinfo import ZoneInfo

    from app.models import Event, RentalItem, Room, TicketSession

    for days, opens, closes in HOURS.get(t.get("hours", ""), []):
        for d in days:
            session.add(OpeningHours(business_id=business_id, weekday=d, opens=_time(opens), closes=_time(closes)))
    extras = t.get("add_ons", [])  # offered with every one-to-one appointment of this template
    # Rooms: (name, a word in the names of the services that use it, a word that rules a service out),
    # e.g. ("Massage room 1", "massage", "couples"): single massages, but not the couples one.
    rooms = [(Room(business_id=business_id, name=spec[0], position=i), spec[1], spec[2] if len(spec) > 2 else None)
             for i, spec in enumerate(t.get("rooms", []))]
    session.add_all(r for r, _, _ in rooms)
    session.flush()
    for svc in t.get("services", []):
        name, description, minutes, price, spots, times = svc[:6]
        options = svc[6] if len(svc) > 6 else {}  # e.g. {"staff_needed": 2} for a couples treatment
        low = name.lower()
        needs = [r.id for r, word, not_word in rooms if word in low and not (not_word and not_word in low)] if spots == 1 else []
        sizes = [{"size": z, "price_cents": p, "minutes": m} for z, p, m in options.get("size_options", [])]
        party = options.get("party")  # (included guests, each extra, most)
        session.add(Service(room_ids=needs or None, staff_needed=options.get("staff_needed", 1), size_options=sizes,
                            included_guests=party[0] if party else None, extra_guest_cents=party[1] if party else 0, max_guests=party[2] if party else None,
                            pay_mode="deposit" if options.get("deposit") else "visit", deposit_cents=options.get("deposit", 0),
                            at_customer=bool(t.get("at_customer")) and spots == 1, business_id=business_id, name=name, description=description, duration_minutes=minutes, price_cents=price,
                            capacity=spots, buffer_minutes=10 if spots == 1 else 0,
                            class_times=[{"weekday": d, "start": s, "instructor_id": None} for d, s in times or []],
                            add_ons=[{"name": n, "price_cents": p, "minutes": m} for n, p, m in extras] if spots == 1 else []))
    for i, (name, credits, price, days, description) in enumerate(t.get("packs", [])):
        session.add(PackPlan(business_id=business_id, name=name, position=i, credits=credits, price_cents=price, expires_days=days,
                             applies_to=ANY_SERVICE, description=description))
    for i, (name, price, interval, description, perks) in enumerate(t.get("plans", [])):
        session.add(MemberPlan(business_id=business_id, name=name, price_cents=price, interval=interval, description=description, perks=perks, position=i))
    if w := t.get("waiver"):
        name, kind, body, questions, kinds, ask_age = w
        session.add(WaiverTemplate(business_id=business_id, name=name, kind=kind, body=body.format(business=business_name), questions=questions,
                                   ask_age=ask_age, applies_to=[{"kind": k, "id": None} for k in kinds]))
    zone = ZoneInfo(tz)
    today = datetime.now(UTC).astimezone(zone).date()
    for name, summary, category, minutes, min_age, types, weekday, at, capacity in t.get("events", []):
        event = Event(business_id=business_id, name=name, summary=summary, category=category, duration_minutes=minutes, venue_name=business_name,
                      min_age=min_age, ticket_types=[{"name": x[0], "price_cents": x[1], "capacity": x[2], **(x[3] if len(x) > 3 else {})} for x in types],
                      max_per_order=10)
        session.add(event)
        session.flush()
        first = today + timedelta(days=(weekday - today.weekday()) % 7 or 7)
        for week in range(4):
            starts = datetime.combine(first + timedelta(weeks=week), _time(at), tzinfo=zone)
            session.add(TicketSession(business_id=business_id, kind="event", parent_id=event.id, starts_at=starts,
                                      ends_at=starts + timedelta(minutes=minutes), capacity=capacity))
    for spec in t.get("rentals", []):
        name, category, description, unit, price, units, lo, hi, deposit, pickup, back, cancel = spec[:12]
        session.add(RentalItem(business_id=business_id, name=name, category=category, description=description, rate_unit=unit, price_cents=price,
                               units=units, min_length=lo, max_length=hi, deposit_cents=deposit, pickup_time=_time(pickup), return_time=_time(back),
                               cancel_hours=cancel, kind=spec[12] if len(spec) > 12 else "equipment", **(spec[13] if len(spec) > 13 else {})))
