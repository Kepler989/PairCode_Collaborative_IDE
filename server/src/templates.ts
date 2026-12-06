import type { LanguageSpec, SupportedLanguage } from './types.js';

export const LANGUAGE_SPECS: Record<SupportedLanguage, LanguageSpec> = {
  python: {
    id: 'python',
    label: 'Python 3',
    shortLabel: 'PY',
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

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = ['python', 'javascript', 'cpp'];

export function isSupportedLanguage(value: unknown): value is SupportedLanguage {
  return typeof value === 'string' && value in LANGUAGE_SPECS;
}
