import pytest
from router import Command, confirmation, is_phantom, load_manifest, match, parse_minutes, spoken_minutes

MATCH = [
    ("Ten minute timer.", Command("start_timer", {"minutes": 10})),
    ("Set a timer for 25 minutes", Command("start_timer", {"minutes": 25})),
    ("set a timer for half an hour please", Command("start_timer", {"minutes": 30})),
    ("Start a 5-minute timer", Command("start_timer", {"minutes": 5})),
    ("timer for an hour", Command("start_timer", {"minutes": 60})),
    ("A one minute timer", Command("start_timer", {"minutes": 1})),
    ("Set a timer for ninety minutes", Command("start_timer", {"minutes": 90})),
    ("Cancel the timer.", Command("cancel_timer", {})),
    ("stop the timer", Command("cancel_timer", {})),
    ("Show the weather", Command("open_app", {"app": "weather"})),
    ("open calendar", Command("open_app", {"app": "calendar"})),
    ("Show me my to do list", Command("open_app", {"app": "todo"})),
    ("Add milk to my list.", Command("add_todo", {"title": "milk"})),
    ("add call the dentist to the todo list please", Command("add_todo", {"title": "call the dentist"})),
    ("Go home", Command("go_home", {})),
    ("show the clock", Command("go_home", {})),
    ("That's all.", Command("end_session", {})),
    ("Stop listening", Command("end_session", {})),
    ("goodbye", Command("end_session", {})),
    ("Two and a half minute timer", Command("unparsed_timer", {})),
    ("set a timer for a bit", Command("unparsed_timer", {})),
]

NO_MATCH = [
    "What's the weather like in Lisbon next week?",
    "Tell me about the history of timekeeping",
    "How long should I boil an egg?",
    "I listened to a good show yesterday",
    "Add some context to what you said",
    "",
]


@pytest.mark.parametrize("text,expected", MATCH)
def test_match(text, expected):
    assert match(text) == expected


@pytest.mark.parametrize("text", NO_MATCH)
def test_no_match(text):
    assert match(text) is None


def test_ninety_minutes_is_matched_so_the_clock_can_refuse_it():
    # Range is the kiosk's rule (1 to 60); the router only parses.
    assert match("Set a timer for ninety minutes").params["minutes"] == 90


@pytest.mark.parametrize("text,n", [("ten", 10), ("twenty five", 25), ("45", 45), ("half an hour", 30),
                                     ("an hour", 60), ("a minute", 1), ("an hour and a half", 90)])
def test_parse_minutes(text, n):
    assert parse_minutes(text) == n


def test_parse_minutes_refuses_fractions_and_nonsense():
    assert parse_minutes("two and a half") is None
    assert parse_minutes("a bit") is None


def test_spoken_minutes():
    assert spoken_minutes(1) == "One minute"
    assert spoken_minutes(10) == "Ten minutes"
    assert spoken_minutes(25) == "Twenty five minutes"


@pytest.mark.parametrize("text", ["Thank you.", "thanks for watching", "Thank you for watching.", "you", "."])
def test_phantoms(text):
    assert is_phantom(text)


def test_real_short_turns_are_not_phantoms():
    assert not is_phantom("Go home")
    assert not is_phantom("Thanks, that's all")


def test_add_todo_title_is_cleaned_and_capped():
    assert match("add    buy   oat milk   to my list")  == Command("add_todo", {"title": "buy oat milk"})
    long = "add " + "x" * 200 + " to my list"
    assert len(match(long).params["title"]) == 80


def test_confirmations_come_from_the_manifest_and_the_clocks_answer():
    m = load_manifest()
    assert confirmation(m, Command("start_timer", {"minutes": 10}), {"ok": True, "minutes": 10}) == "Ten minutes, starting now."
    assert confirmation(m, Command("start_timer", {"minutes": 90}), {"ok": False, "reason": "out_of_range"}) == "The timer goes up to sixty minutes."
    assert confirmation(m, Command("open_app", {"app": "weather"}), {"ok": True, "app": "weather"}) == "Here's the weather."
    assert confirmation(m, Command("open_app", {"app": "weather"}), {"ok": False, "reason": "app_not_enabled"}) == "The weather isn't on this clock."
    assert confirmation(m, Command("add_todo", {"title": "milk"}), {"ok": True, "title": "milk"}) == "Added milk."
    assert confirmation(m, Command("unparsed_timer", {}), {"ok": True}) == "Say it like this: ten minute timer."
    assert confirmation(m, Command("go_home", {}), {"ok": False, "reason": "something_new"}) == "That didn't work."


def test_every_manifest_command_except_unparsed_has_an_rpc():
    for c in load_manifest()["commands"]:
        assert (c["rpc"] is None) == (c["name"] == "unparsed_timer")
