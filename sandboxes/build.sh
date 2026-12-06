#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "Building sandbox image: paircode-sandbox-python:latest"
docker build -t paircode-sandbox-python:latest "${SCRIPT_DIR}/python"

echo "Building sandbox image: paircode-sandbox-node:latest"
docker build -t paircode-sandbox-node:latest "${SCRIPT_DIR}/node"

echo "Building sandbox image: paircode-sandbox-cpp:latest"
docker build -t paircode-sandbox-cpp:latest "${SCRIPT_DIR}/cpp"

echo "All sandbox images built successfully."
