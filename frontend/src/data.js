// Static Learn content (Concept Card notes only, no trace) and fixed UI lines.
export const ARRAY = [3, 8, 12, 17, 23, 31, 38, 42, 56];
export const TARGET = 31;

export const QUOTES = [
  'Nine numbers. One target. You’ve got this.',
  'Computers can’t glance. You’re about to show one how to search smart.',
  'Every search engine started with an idea this simple.',
  'Smart searching beats fast searching.',
  'Fewer checks, sharper thinking — and you’re already a sharp thinker.',
  'If you can compare two numbers, you can do this.',
  'Big lists don’t scare good searchers. Neither should this one.',
];

export const THINK = ['Reading what you wrote…', 'Checking your steps against the card', 'Spotting what you already got right', 'Picking the nudge that fits you best'];
export const THINK_SOL = ['Reading your request', 'Laying out the full trace', 'Keeping it step by step'];

export const TEMPLATE = 'low = , high = \nStep 1: mid = , value = , so …\nFound at index , mids checked: ';

export const TREE = [
  ['Precondition', 'Binary Search only works on a collection sorted in ascending order.', [['Sorted ascending', 'Order lets one comparison rule out a whole half.'], ['Distinct elements', 'Every element is different.'], ['Zero-based indexing', 'The first element is at index 0.']]],
  ['Setup', 'Start with the whole array as the search range.', [['low = first index', 'low starts at 0.'], ['high = last index', 'high starts at n − 1.']]],
  ['Each iteration', 'Find the middle, compare, keep the half that can still hold the target.', [['Middle index', 'mid = floor((low + high) / 2).'], ['Equal → found', 'The search ends.'], ['Smaller → low = mid + 1', 'The target must be in the right half.'], ['Greater → high = mid − 1', 'The target must be in the left half.']]],
  ['Termination', 'The loop runs while low <= high.', [['Target found', 'Stop as soon as the middle equals the target.'], ['low > high', 'The range is empty: not present (−1).']]],
  ['Cost', 'Each iteration removes about half of what is left.', [['Time O(log n)', 'Logarithmic in the number of elements.'], ['Space O(1)', 'Constant extra space, iteratively.']]],
];

export const CARDS = [
  ['Why must the array be sorted?', 'Order is what lets one comparison rule out a whole half.'],
  ['How is mid calculated?', 'mid = floor((low + high) / 2).'],
  ['After comparing, why low = mid + 1 and not mid?', 'mid was just checked and isn’t the target, so it leaves the range.'],
  ['When does the loop stop?', 'When the target is found, or when low passes high.'],
];

export const CHART_STEPS = [['Step 1 · mid 4', 'indices 0–8', 100], ['Step 2 · mid 6', 'indices 5–8', 44], ['Step 3 · mid 5', 'index 5', 11]];

export const CODE = `def binary_search(arr, target):
    low, high = 0, len(arr) - 1
    while low <= high:
        mid = (low + high) // 2
        if arr[mid] == target:
            return mid
        if arr[mid] < target:
            low = mid + 1
        else:
            high = mid - 1
    return -1`;

// Centre-stage lessons. LEARN uses a Concept Card test case (not the practice problem), so it
// teaches the method without giving away today's answer; it runs outside any run (no turn, no hint).
export const LEARN_LESSON = {
  eyebrow: 'Learn it first · no turn used',
  title: 'How Binary Search finds 27',
  array: [2, 5, 9, 14, 18, 21, 27],
  target: 27,
  steps: [
    { say: 'Binary Search only works on a sorted array. Here is one from the card. Let’s find 27.', low: null, high: null, mid: null },
    { say: 'Start with the whole range: low is the first index, 0, and high is the last, 6.', low: 0, high: 6, mid: null },
    { say: 'Find the middle: mid = floor((0 + 6) / 2) = 3. The value there is 14.', low: 0, high: 6, mid: 3 },
    { say: '14 is smaller than 27, so 27 can only be on the right. Drop the left half: low = mid + 1 = 4.', low: 4, high: 6, mid: null },
    { say: 'New middle: floor((4 + 6) / 2) = 5. That is 21, still smaller, so low = 5 + 1 = 6.', low: 4, high: 6, mid: 5 },
    { say: 'Now low and high are both 6, so mid = 6. The value is 27. Found at index 6!', low: 6, high: 6, mid: 6, found: true },
    { say: 'Three middle elements inspected instead of seven. If low ever passed high, the target would be absent and we’d return −1.', low: 6, high: 6, mid: 6, found: true },
  ],
};

// Worked trace of the practice problem: shown only once the run is complete.
export const REVEAL_LESSON = {
  eyebrow: 'Worked solution',
  title: 'How Binary Search finds 31',
  array: ARRAY,
  target: TARGET,
  steps: [
    { say: 'Start with the whole array: low = 0, high = 8.', low: 0, high: 8, mid: null },
    { say: 'mid = floor((0 + 8) / 2) = 4, and array[4] = 23.', low: 0, high: 8, mid: 4 },
    { say: '31 is greater than 23, so the left half goes: low = 4 + 1 = 5.', low: 5, high: 8, mid: null },
    { say: 'mid = floor((5 + 8) / 2) = 6, and array[6] = 38.', low: 5, high: 8, mid: 6 },
    { say: '31 is smaller than 38, so the right half goes: high = 6 − 1 = 5.', low: 5, high: 5, mid: null },
    { say: 'mid = floor((5 + 5) / 2) = 5, and array[5] = 31. Found at index 5 after inspecting 3 middle elements.', low: 5, high: 5, mid: 5, found: true },
  ],
};
