"""Static domain knowledge: trades, skills, cities and indicative wage bands.

Wage bands are *illustrative* daily ranges in INR, used only to flag offers that look
unusually low. They are not legal minimum wages - replace with state notified rates.
"""

TRADES = {
    "mason": {
        "label": {"en": "Mason", "hi": "राजमिस्त्री", "mr": "गवंडी"},
        "keywords": ["mason", "mistri", "mistry", "raj mistri", "rajmistri", "राजमिस्त्री", "मिस्त्री", "गवंडी", "gawandi", "bricklayer"],
        "skills": ["Brick work", "Plastering", "Concrete", "Foundation", "Waterproofing", "Stone work", "Block work"],
        "wage": (700, 1200),
    },
    "carpenter": {
        "label": {"en": "Carpenter", "hi": "बढ़ई", "mr": "सुतार"},
        "keywords": ["carpenter", "badhai", "barhai", "carpentry", "बढ़ई", "बढई", "सुतार", "sutar", "woodwork", "wood work"],
        "skills": ["Furniture making", "Door and window frames", "Modular kitchen", "Wood polish", "False ceiling", "Wardrobes", "Repair"],
        "wage": (700, 1300),
    },
    "electrician": {
        "label": {"en": "Electrician", "hi": "इलेक्ट्रीशियन", "mr": "इलेक्ट्रिशियन"},
        "keywords": ["electrician", "electric", "wireman", "wiring", "bijli", "बिजली", "इलेक्ट्रीशियन", "इलेक्ट्रिशियन", "वायरमन", "वायरिंग"],
        "skills": ["House wiring", "Panel board", "Fan and light fitting", "Inverter install", "Earthing", "CCTV", "Fault finding"],
        "wage": (700, 1400),
    },
    "plumber": {
        "label": {"en": "Plumber", "hi": "प्लंबर", "mr": "प्लंबर"},
        "keywords": ["plumber", "plumbing", "nal", "pipe", "प्लंबर", "प्लम्बर", "नल", "पाइप", "नळ"],
        "skills": ["Pipe fitting", "Leak repair", "Bathroom fitting", "Water tank", "Drainage", "Motor pump", "CPVC / PVC"],
        "wage": (700, 1300),
    },
    "painter": {
        "label": {"en": "Painter", "hi": "पेंटर", "mr": "पेंटर"},
        "keywords": ["painter", "painting", "paint", "rang", "पेंटर", "पेंट", "रंग", "रंगारी", "putty", "पुट्टी"],
        "skills": ["Interior painting", "Exterior painting", "Putty and primer", "Texture finish", "Waterproof coating", "Wood polish", "Wall design"],
        "wage": (650, 1100),
    },
    "welder": {
        "label": {"en": "Welder", "hi": "वेल्डर", "mr": "वेल्डर"},
        "keywords": ["welder", "welding", "weld", "fabricator", "fabrication", "वेल्डर", "वेल्डिंग", "फैब्रिकेशन"],
        "skills": ["Arc welding", "Gate and grill", "Steel structure", "Shed fabrication", "Gas cutting", "MIG welding", "Staircase railing"],
        "wage": (800, 1500),
    },
    "tiler": {
        "label": {"en": "Tile Fitter", "hi": "टाइल मिस्त्री", "mr": "टाइल फिटर"},
        "keywords": ["tile", "tiler", "tiles", "marble", "flooring", "टाइल", "टाइल्स", "फर्श", "फ्लोरिंग", "मार्बल"],
        "skills": ["Floor tiling", "Wall tiling", "Marble and granite", "Vitrified tiles", "Grouting", "Bathroom tiling"],
        "wage": (800, 1400),
    },
    "labourer": {
        "label": {"en": "Construction Labourer", "hi": "मजदूर", "mr": "मजूर"},
        "keywords": ["labour", "labor", "labourer", "helper", "majdoor", "mazdoor", "मजदूर", "मज़दूर", "मजूर", "हेल्पर", "बेलदार"],
        "skills": ["Material shifting", "Mixing concrete", "Site cleaning", "Scaffolding help", "Excavation", "Loading and unloading"],
        "wage": (500, 800),
    },
}

# name -> (lat, lng, aliases)
CITIES = {
    "Pune": (18.5204, 73.8567, ["pune", "पुणे", "पूना"]),
    "Mumbai": (19.0760, 72.8777, ["mumbai", "bombay", "मुंबई"]),
    "Nagpur": (21.1458, 79.0882, ["nagpur", "नागपुर", "नागपूर"]),
    "Nashik": (19.9975, 73.7898, ["nashik", "nasik", "नाशिक"]),
    "Kolhapur": (16.7050, 74.2433, ["kolhapur", "कोल्हापुर", "कोल्हापूर"]),
    "Delhi": (28.6139, 77.2090, ["delhi", "दिल्ली"]),
    "Lucknow": (26.8467, 80.9462, ["lucknow", "लखनऊ"]),
    "Jaipur": (26.9124, 75.7873, ["jaipur", "जयपुर"]),
    "Indore": (22.7196, 75.8577, ["indore", "इंदौर"]),
    "Ahmedabad": (23.0225, 72.5714, ["ahmedabad", "अहमदाबाद"]),
    "Bengaluru": (12.9716, 77.5946, ["bengaluru", "bangalore", "बेंगलुरु", "बैंगलोर"]),
    "Hyderabad": (17.3850, 78.4867, ["hyderabad", "हैदराबाद"]),
    "Patna": (25.5941, 85.1376, ["patna", "पटना"]),
    "Kolkata": (22.5726, 88.3639, ["kolkata", "calcutta", "कोलकाता"]),
    "Chennai": (13.0827, 80.2707, ["chennai", "madras", "चेन्नई"]),
}


def trade_label(trade, lang="en"):
    t = TRADES.get(trade)
    return t["label"].get(lang) or t["label"]["en"] if t else trade


def meta():
    return {
        "trades": {k: {"label": v["label"], "skills": v["skills"], "wage": v["wage"]} for k, v in TRADES.items()},
        "cities": {k: {"lat": v[0], "lng": v[1]} for k, v in CITIES.items()},
    }


# Skill check: 4 practical questions per trade, pass mark 3/4. Answers stay on the server.
# (q, [options], index of correct option)
QUIZ = {
    "mason": [
        ("Which cement : sand ratio is common for brick wall plastering?", ["1:1", "1:4 to 1:6", "1:12", "Only cement"], 1),
        ("Why is a brick wall wetted before plastering?", ["To make it heavier", "So it does not suck water from the mortar", "To change colour", "No reason"], 1),
        ("A plumb bob is used to check:", ["Level of floor", "Vertical straightness", "Wall thickness", "Cement quality"], 1),
        ("Curing of fresh concrete should continue for at least:", ["1 hour", "1 day", "7 days", "It is not needed"], 2),
    ],
    "carpenter": [
        ("Which wood is more resistant to termites and weather?", ["Teak", "Pine softwood", "Cardboard", "Bamboo shoots"], 0),
        ("A try square is used to check:", ["Colour", "Right angles (90°)", "Moisture", "Weight"], 1),
        ("Before polishing wood you should first:", ["Sand the surface smooth", "Wet it with water", "Paint it", "Nothing"], 0),
        ("Marine plywood is best for:", ["Wet areas like kitchen/bath", "Only decoration", "Roofing", "Nothing"], 0),
    ],
    "electrician": [
        ("Before repairing a switch board you must:", ["Touch the wire to test", "Switch off the main supply/MCB", "Wear wet gloves", "Work fast"], 1),
        ("The earth wire colour in India is usually:", ["Red", "Black", "Green / green-yellow", "Blue"], 2),
        ("An MCB protects a circuit from:", ["Dust", "Overload and short circuit", "Low voltage only", "Noise"], 1),
        ("A tester shows light on the 'neutral' wire. This means:", ["All is normal", "Possible wiring fault", "Wire is cold", "Bulb is new"], 1),
    ],
    "plumber": [
        ("Teflon tape is used on threaded joints to:", ["Colour the pipe", "Seal and prevent leakage", "Cut the pipe", "Increase pressure"], 1),
        ("Hot water lines should use:", ["Normal PVC", "CPVC or suitable hot-water pipe", "Cardboard pipe", "Any pipe"], 1),
        ("A bathroom drain needs a slope so that:", ["Water flows out and does not collect", "It looks nice", "Pipe is cheaper", "No reason"], 0),
        ("A trap (U-bend) under a basin prevents:", ["Water flow", "Foul gas from the drain entering the room", "Pipe rust", "Noise"], 1),
    ],
    "painter": [
        ("Before painting a new wall you should apply:", ["Final coat only", "Putty and primer", "Water only", "Oil"], 1),
        ("Damp or leaking walls should be:", ["Painted straight away", "Fixed (waterproofed) and dried first", "Covered with wallpaper", "Ignored"], 1),
        ("Why are two coats of emulsion applied?", ["For even colour and coverage", "To waste paint", "To dry faster", "No reason"], 0),
        ("Which tool gives a clean line near ceilings and frames?", ["Masking tape", "Hammer", "Saw", "Sand"], 0),
    ],
    "welder": [
        ("You must always wear this while arc welding:", ["Sunglasses", "Welding helmet/shield with proper shade", "Nothing", "Cap only"], 1),
        ("Welding near petrol or inflammable material is:", ["Fine", "Dangerous. Remove it first", "Faster", "Allowed at night"], 1),
        ("MS stands for:", ["Mild Steel", "Metal Spark", "Multi Section", "Max Strength"], 0),
        ("Slag on a welded joint should be:", ["Left as is", "Chipped off and cleaned", "Painted over", "Hidden"], 1),
    ],
    "tiler": [
        ("Floor tiles are checked for level using:", ["Spirit level", "Thermometer", "Scale only", "Eye guess"], 0),
        ("Spacers between tiles help to:", ["Keep even gaps for grouting", "Cut tiles", "Colour tiles", "Save cement"], 0),
        ("Tiles should be soaked/wetted if they are:", ["Porous, as per type", "Never", "Always glass", "Only red"], 0),
        ("Grout is filled after:", ["Adhesive/mortar has set", "Before laying", "Never", "At once, wet"], 0),
    ],
    "labourer": [
        ("When lifting heavy loads you should:", ["Bend your back", "Bend knees, keep back straight", "Jerk it quickly", "Lift alone always"], 1),
        ("On a construction site a helmet protects from:", ["Falling objects", "Rain only", "Sound", "Nothing"], 0),
        ("Working on scaffolding, you should:", ["Check it is firm and use a harness if high", "Run on it", "Jump", "Ignore rules"], 0),
        ("If a coworker is hurt, first:", ["Ignore", "Call for help / first aid and inform supervisor", "Go home", "Take photo only"], 1),
    ],
}
