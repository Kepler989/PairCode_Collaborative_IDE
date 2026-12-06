import type { LanguageOption, SnippetPreset, SupportedLanguage } from './types';

export const CURSOR_COLORS = [
  { hex: '#4EC9B0', name: 'Teal' },
  { hex: '#569CD6', name: 'VS Blue' },
  { hex: '#CE9178', name: 'Terracotta' },
  { hex: '#C586C0', name: 'Orchid' },
  { hex: '#DCDCAA', name: 'Amber' },
  { hex: '#4FC1FF', name: 'Cyan' },
  { hex: '#F48771', name: 'Coral' },
  { hex: '#B5CEA8', name: 'Sage' },
] as const;

export const LANGUAGE_OPTIONS: Record<SupportedLanguage, LanguageOption> = {
  python: {
    id: 'python',
    label: 'Python 3',
    shortLabel: 'PY',
    badgeColor: '#3776AB',
    fileName: 'main.py',
    monacoLanguage: 'python',
    runtimeVersion: 'Python 3.12 (Alpine)',
    defaultStdin: '10',
    defaultCode: `import sys


def fibonacci_sequence(count: int) -> list[int]:
    seq = [0, 1]
    for _ in range(max(0, count - 2)):
        seq.append(seq[-1] + seq[-2])
    return seq[:count]


def main() -> None:
    raw = sys.stdin.read().strip()
    n = int(raw) if raw.isdigit() else 10
    nums = fibonacci_sequence(n)
    print(f"First {n} Fibonacci numbers:")
    print(" ".join(map(str, nums)))


if __name__ == "__main__":
    main()
`,
  },
  javascript: {
    id: 'javascript',
    label: 'JavaScript (Node.js)',
    shortLabel: 'JS',
    badgeColor: '#D6BA32',
    fileName: 'main.js',
    monacoLanguage: 'javascript',
    runtimeVersion: 'Node.js 22 (Alpine)',
    defaultStdin: '10',
    defaultCode: `const fs = require('node:fs');

function fibonacciSequence(count) {
  const seq = [0, 1];
  for (let i = 2; i < count; i++) {
    seq.push(seq[i - 1] + seq[i - 2]);
  }
  return seq.slice(0, count);
}

const raw = fs.readFileSync(0, 'utf8').trim();
const n = /^\\d+$/.test(raw) ? Number(raw) : 10;
const nums = fibonacciSequence(n);

console.log(\`First \${n} Fibonacci numbers:\`);
console.log(nums.join(' '));
`,
  },
  cpp: {
    id: 'cpp',
    label: 'C++ (g++)',
    shortLabel: 'C++',
    badgeColor: '#00599C',
    fileName: 'main.cpp',
    monacoLanguage: 'cpp',
    runtimeVersion: 'g++ C++20 (Alpine)',
    defaultStdin: '10',
    defaultCode: `#include <iostream>
#include <vector>

std::vector<long long> fibonacci_sequence(int count) {
    std::vector<long long> seq;
    seq.reserve(count);
    for (int i = 0; i < count; ++i) {
        if (i < 2) {
            seq.push_back(i);
        } else {
            seq.push_back(seq[i - 1] + seq[i - 2]);
        }
    }
    return seq;
}

int main() {
    int n = 10;
    if (!(std::cin >> n) || n < 0) {
        n = 10;
    }

    auto nums = fibonacci_sequence(n);
    std::cout << "First " << n << " Fibonacci numbers:\\n";
    for (std::size_t i = 0; i < nums.size(); ++i) {
        if (i > 0) std::cout << ' ';
        std::cout << nums[i];
    }
    std::cout << '\\n';
    return 0;
}
`,
  },
};

export const LANGUAGE_LIST: LanguageOption[] = [
  LANGUAGE_OPTIONS.python,
  LANGUAGE_OPTIONS.javascript,
  LANGUAGE_OPTIONS.cpp,
];

export const SNIPPET_PRESETS: SnippetPreset[] = [
  {
    id: 'fibonacci',
    title: 'Fibonacci (STDIN)',
    description: 'Reads N from stdin and outputs sequence',
    stdin: '12',
    code: {
      python: LANGUAGE_OPTIONS.python.defaultCode,
      javascript: LANGUAGE_OPTIONS.javascript.defaultCode,
      cpp: LANGUAGE_OPTIONS.cpp.defaultCode,
    },
  },
  {
    id: 'two-sum',
    title: 'Two Sum (Interview)',
    description: 'Hash map pair lookup from stdin',
    stdin: '2 7 11 15\n9',
    code: {
      python: `import sys


def two_sum(nums: list[int], target: int) -> list[int]:
    seen: dict[int, int] = {}
    for idx, value in enumerate(nums):
        diff = target - value
        if diff in seen:
            return [seen[diff], idx]
        seen[value] = idx
    return []


lines = [line.strip() for line in sys.stdin.read().splitlines() if line.strip()]
nums = [int(x) for x in lines[0].split()] if len(lines) > 0 else [2, 7, 11, 15]
target = int(lines[1]) if len(lines) > 1 else 9
print(f"nums={nums}, target={target}")
print("indices:", two_sum(nums, target))
`,
      javascript: `const fs = require('node:fs');

function twoSum(nums, target) {
  const seen = new Map();
  for (let i = 0; i < nums.length; i++) {
    const diff = target - nums[i];
    if (seen.has(diff)) return [seen.get(diff), i];
    seen.set(nums[i], i);
  }
  return [];
}

const lines = fs.readFileSync(0, 'utf8').trim().split(/\\r?\\n/).filter(Boolean);
const nums = lines[0] ? lines[0].split(/\\s+/).map(Number) : [2, 7, 11, 15];
const target = lines[1] ? Number(lines[1]) : 9;
console.log(\`nums=[\${nums.join(', ')}], target=\${target}\`);
console.log('indices:', twoSum(nums, target));
`,
      cpp: `#include <iostream>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

int main() {
    std::string line;
    std::vector<int> nums = {2, 7, 11, 15};
    int target = 9;

    if (std::getline(std::cin, line) && !line.empty()) {
        nums.clear();
        std::istringstream iss(line);
        int x;
        while (iss >> x) nums.push_back(x);
        if (!(std::cin >> target)) target = 9;
    }

    std::unordered_map<int, int> seen;
    for (int i = 0; i < static_cast<int>(nums.size()); ++i) {
        int diff = target - nums[i];
        if (seen.count(diff)) {
            std::cout << "indices: [" << seen[diff] << ", " << i << "]\\n";
            return 0;
        }
        seen[nums[i]] = i;
    }
    std::cout << "indices: []\\n";
    return 0;
}
`,
    },
  },
  {
    id: 'timeout-probe',
    title: 'Timeout Probe (5s Kill)',
    description: 'Verifies hard 5s container kill',
    stdin: '',
    code: {
      python: `import time

print("Starting infinite loop — sandbox should terminate this at 5.0s...", flush=True)
while True:
    time.sleep(0.25)
`,
      javascript: `console.log("Starting infinite loop — sandbox should terminate this at 5.0s...");
while (true) {
  // Busy wait to test hard 5s container timeout
}
`,
      cpp: `#include <iostream>

int main() {
    std::cout << "Starting infinite loop — sandbox should terminate this at 5.0s..." << std::endl;
    volatile long long i = 0;
    while (true) {
        ++i;
    }
    return 0;
}
`,
    },
  },
  {
    id: 'sandbox-probe',
    title: 'Isolation Audit',
    description: 'Checks --network none & --read-only rootfs',
    stdin: '',
    code: {
      python: `import socket

print("1. Testing --read-only root filesystem...")
try:
    with open("/etc/probe.txt", "w") as f:
        f.write("breach")
    print("FAIL: rootfs was writable!")
except OSError as exc:
    print(f"PASS: rootfs blocked ({exc.strerror})")

print("2. Testing --network none...")
try:
    socket.create_connection(("1.1.1.1", 80), timeout=1)
    print("FAIL: network reachable!")
except OSError as exc:
    print(f"PASS: network blocked ({exc.strerror or exc})")
`,
      javascript: `const fs = require('node:fs');
const net = require('node:net');

console.log('1. Testing --read-only root filesystem...');
try {
  fs.writeFileSync('/probe.txt', 'breach');
  console.log('FAIL: rootfs was writable!');
} catch (err) {
  console.log('PASS: rootfs blocked (' + err.code + ')');
}

console.log('2. Testing --network none...');
const sock = net.connect({ host: '1.1.1.1', port: 80, timeout: 1000 });
sock.on('connect', () => {
  console.log('FAIL: network reachable!');
  sock.destroy();
});
sock.on('error', (err) => {
  console.log('PASS: network blocked (' + err.code + ')');
});
`,
      cpp: `#include <fstream>
#include <iostream>

int main() {
    std::cout << "1. Testing --read-only root filesystem...\\n";
    std::ofstream f("/probe.txt");
    if (!f.is_open()) {
        std::cout << "PASS: rootfs blocked (cannot open /probe.txt for writing)\\n";
    } else {
        std::cout << "FAIL: rootfs was writable!\\n";
    }
    std::cout << "2. Testing /tmp tmpfs write...\\n";
    std::ofstream tmp("/tmp/ok.txt");
    std::cout << (tmp.is_open() ? "PASS: /tmp tmpfs writable for compilation\\n" : "FAIL: /tmp unavailable\\n");
    return 0;
}
`,
    },
  },
];

export function pickRandomColor(): string {
  const index = Math.floor(Math.random() * CURSOR_COLORS.length);
  return CURSOR_COLORS[index].hex;
}

export function isDefaultTemplateCode(code: string): boolean {
  const trimmed = code.trim();
  return LANGUAGE_LIST.some((lang) => lang.defaultCode.trim() === trimmed);
}
