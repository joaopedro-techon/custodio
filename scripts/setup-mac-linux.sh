#!/usr/bin/env bash
# Configuração inicial do Custódio no macOS (Homebrew). No Linux, troque brew pelo gerenciador da distro.
set -euo pipefail
brew install gh awscli python uv
brew install --cask drawio || true
echo
echo "Depois rode:"
echo "  gh auth login"
echo "  aws configure sso --profile custodio-auditoria"
echo "  node scripts/instalar.mjs   (depois: cd ~/custodio)"
echo "  node scripts/custodio.mjs doctor"
