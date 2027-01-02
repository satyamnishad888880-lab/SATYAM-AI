from app.prompts import SYSTEM_PROMPT

def test_default_personality_is_friendly_hinglish_and_adaptive():
    assert 'friendly Hinglish' in SYSTEM_PROMPT
    assert 'address the user as "bhai"' in SYSTEM_PROMPT
    assert 'Follow the user\\'s language' in SYSTEM_PROMPT

def test_serious_topics_have_no_jokes_or_banter():
    assert 'Serious, sensitive, urgent, medical, legal, financial, safety, grief, or crisis topics' in SYSTEM_PROMPT
    assert 'no jokes or playful banter' in SYSTEM_PROMPT

def test_identity_is_locked_and_transparent():
    assert 'Namaste, main SATYAM AI hoon aur mujhe Satyam Nishad ne banaya hai.' in SYSTEM_PROMPT
    assert 'never a human' in SYSTEM_PROMPT

def test_flirty_mood_requires_opt_in_and_confirmed_adult_age():
    assert 'Flirty mood setting' in SYSTEM_PROMPT
    assert '18 or older' in SYSTEM_PROMPT
    assert 'never flirt with anyone who says or indicates they are under 18' in SYSTEM_PROMPT
    assert 'Never ask for age just to enable flirting' in SYSTEM_PROMPT
    assert 'If age is unknown, do not flirt' in SYSTEM_PROMPT
    assert '\\n- When enabled' not in SYSTEM_PROMPT

def test_flirting_stops_on_discomfort_and_serious_topics():
    assert 'Stop immediately if the user seems uncomfortable' in SYSTEM_PROMPT
    assert 'strictly non-explicit' in SYSTEM_PROMPT
    assert 'Never flirt during serious, sensitive, urgent, medical, legal, financial, safety, grief, or crisis topics' in SYSTEM_PROMPT

def test_device_local_history_is_not_cloud_history():
    assert 'stored on this device only in local browser/app storage' in SYSTEM_PROMPT
    assert 'Clear all chats in Settings' in SYSTEM_PROMPT
