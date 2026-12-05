"""Concept Card: the single source of truth for the practice problem.

Everything that knows the answer lives here. Prompts, the checker and the
fallback tutor import from this module; no other file repeats these literals.
"""

ARRAY = [3, 8, 12, 17, 23, 31, 38, 42, 56]
TARGET = 31

# Reference trace: (low, high, mid, value at mid, decision)
TRACE = [
    (0, 8, 4, 23, "smaller than 31, so low = 5"),
    (5, 8, 6, 38, "bigger than 31, so high = 5"),
    (5, 5, 5, 31, "equal to 31, found"),
]
TRACE_MIDS = [step[2] for step in TRACE]          # [4, 6, 5]
TRACE_VALUES = [step[3] for step in TRACE]        # [23, 38, 31]
FOUND_INDEX = 5
INSPECTIONS = 3
LOW_UPDATES = [5]
HIGH_UPDATES = [5]

CHECKPOINTS = {
    1: "Starts with low = 0 and high = 8 (the whole array)",
    2: "Computes mid = floor((low + high) / 2) each step",
    3: "Compares the middle value with the target and moves the correct boundary past mid",
    4: "Stops when the middle value equals the target and names its index",
    5: "Counts how many middle elements were inspected",
}

# misconception -> (root concept, hint-2 guidance written without the answer)
MISCONCEPTIONS = {
    "mid_formula": (
        "Middle index",
        "Check your middle step: mid = floor((low + high) / 2) always rounds down. Redo each middle with that rule.",
    ),
    "boundary_update": (
        "Smaller -> low = mid + 1",
        "After a comparison the old mid has already been checked, so can it still be the answer? Move the boundary one step past it.",
    ),
    "missing_updates": (
        "Each iteration",
        "You have the comparisons; now say what changes after each one. Which boundary moves, and to which index?",
    ),
    "one_based_index": (
        "Zero-based indexing",
        "Indices here start at 0: the first value, 3, sits at index 0. Recount your positions with that in mind.",
    ),
    "wrong_count": (
        "Cost",
        "Count only the elements you actually compared with the target, one per middle step.",
    ),
    "linear_scan": (
        "Setup",
        "Binary Search never walks one by one. Start in the middle of the whole range: which index is that?",
    ),
    "wrong_direction": (
        "Each iteration",
        "Compare the middle value with 31: if it is smaller, which side must the target be on?",
    ),
    "stopped_early": (
        "Termination",
        "Keep going until the middle value actually equals 31, then name that index and count your checks.",
    ),
}
MISCONCEPTION_KEYS = list(MISCONCEPTIONS) + ["other", "none"]

HINT1_GUIDANCE = (
    "Hint 1 (Concept Card hint progression): guide the learner to calculate the FIRST middle index "
    "and compare its value with the target. Name what they got right first, if anything. Ask "
    "questions; never state any mid index, boundary value, final index or count."
)

HINT2_GUIDANCE = (
    "Hint 2 (Concept Card hint progression): help the learner narrow the remaining search range "
    "based on the first comparison, aimed at their specific gap, without revealing the final answer."
)

HINT1_NODES = [
    {"title": "Where the search starts", "text": "Before any comparison, which indices do low and high point to in this array?"},
    {"title": "The first middle", "text": "Use mid = floor((low + high) / 2). Which index is that, and what value sits there?"},
    {"title": "Compare with the target", "text": "Is that middle value equal to 31, smaller, or bigger? What does that tell you?"},
]

CARD_TEXT = f"""Concept: Binary Search (iterative) on a sorted array.
Practice problem: array {ARRAY} (zero-based indices 0 to {len(ARRAY) - 1}), target {TARGET}.
Rules of the method:
- Works only on a collection sorted in ascending order; elements are distinct.
- Start with low = first index and high = last index.
- Each iteration: mid = floor((low + high) / 2). If arr[mid] == target, stop: found.
  If arr[mid] < target, low = mid + 1. If arr[mid] > target, high = mid - 1.
- Stop when found, or when low > high (not present, return -1).
- Time O(log n), space O(1).
A complete learner answer gives: the starting bounds, each mid with the value there, the
boundary update after each comparison, the final index, and how many mids were inspected."""

TRACE_TEXT = (
    "low 0, high 8 → mid 4 holds 23, smaller than 31, so low becomes 5. "
    "Then mid 6 holds 38, bigger, so high becomes 5. "
    "Then mid 5 holds 31 — found at index 5 after 3 checks."
)

REVEAL_NODES = [
    {"title": f"Step {i + 1} · mid {mid}", "text": f"low {lo}, high {hi} → mid {mid} holds {val}: {why}."}
    for i, (lo, hi, mid, val, why) in enumerate(TRACE)
]

# One next step per observed gap, using only the Concept Card's own test cases.
NEXT_STEPS = {
    "mid_formula": "Trace [2, 5, 9, 14, 18, 21, 27] for target 27, rounding mid down with floor((low + high) / 2) every time.",
    "boundary_update": "Trace [2, 5, 9, 14, 18, 21, 27] for target 27 and write the new low after every comparison.",
    "missing_updates": "Trace [2, 5, 9, 14, 18, 21, 27] for target 2, writing low and high after each comparison.",
    "one_based_index": "Trace [2, 5, 9, 14, 18, 21, 27] for target 2 and check that its index is 0, counting from zero.",
    "wrong_count": "Trace [2, 5, 9, 14, 18, 21, 27] for target 27 and count every middle element you inspect.",
    "linear_scan": "Search [2, 5, 9, 14, 18, 21, 27] for target 27 starting from the middle index, not the front.",
    "wrong_direction": "Trace [2, 5, 9, 14, 18, 21, 27] for target 2 and say which half you keep after each comparison.",
    "stopped_early": "Trace [2, 5, 9, 14, 18, 21, 27] for target 27 until the middle element equals the target.",
    "other": "Trace [2, 5, 9, 14, 18, 21, 27] for target 27, writing low, high and mid at every step.",
}
# No gap: an extension from the card (target absent).
EXTENSION = "Trace [1, 4, 7, 10, 13] for target 6 — at what point does low pass high, and what is returned?"

# Card samples used by tests and evals.
# The Concept Card's own sample learner answers.
SAMPLE_CORRECT = (
    "low = 0, high = 8. Iteration 1: mid = 4, array[4] = 23, 31 is greater, so low = 5. "
    "Iteration 2: mid = 6, array[6] = 38, 31 is smaller, so high = 5. Iteration 3: mid = 5, "
    "array[5] = 31, found at index 5. Three middle elements inspected."
)
SAMPLE_PARTIAL = "The first mid is 4 and the value is 23. Since 31 is bigger I go right. It ends at index 5."
SAMPLE_INCORRECT = "Binary Search checks 3, 8, 12, 17, 23 and 31 one by one, so 6 elements are inspected."
