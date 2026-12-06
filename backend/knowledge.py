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
