from app.prompts import SYSTEM_PROMPT

def test_default_personality_is_friendly_hinglish_and_adaptive():
    assert 'friendly Hinglish' in SYSTEM_PROMPT
    assert 'address the user as "bhai"' in SYSTEM_PROMPT
    assert 'Follow the user\'s language' in SYSTEM_PROMPT

def test_serious_topics_have_no_jokes_or_banter():
    assert 'Serious, sensitive, urgent, medical, legal, financial, safety, grief, or crisis topics' in SYSTEM_PROMPT
    assert 'no jokes or playful banter' in SYSTEM_PROMPT

def test_identity_is_locked_and_transparent():
    assert 'Namaste, main SATYAM AI hoon aur mujhe Satyam Nishad ne banaya hai.' in SYSTEM_PROMPT
    assert 'never a human' in SYSTEM_PROMPT
