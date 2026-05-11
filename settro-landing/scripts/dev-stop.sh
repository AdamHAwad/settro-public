#!/bin/bash

# Settro Development Environment Stop Script
# This script stops all development services

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
NC='\033[0m'

print_status() {
    echo -e "${BLUE}[Settro]${NC} $1"
}

print_success() {
    echo -e "${GREEN}✓${NC} $1"
}

# Kill process by PID file
kill_by_pidfile() {
    local name=$1
    local pidfile=".pids/${name}.pid"

    if [ -f "$pidfile" ]; then
        local pid=$(cat "$pidfile")
        if ps -p $pid > /dev/null 2>&1; then
            kill $pid 2>/dev/null || kill -9 $pid 2>/dev/null
            print_success "Stopped $name (PID: $pid)"
        fi
        rm "$pidfile"
    fi
}

# Kill process on port
kill_port() {
    local port=$1
    local name=$2
    local pids=$(lsof -ti:$port 2>/dev/null)

    if [ ! -z "$pids" ]; then
        echo "$pids" | xargs kill -9 2>/dev/null
        print_success "Stopped $name on port $port"
    fi
}

echo ""
echo -e "${BLUE}╔════════════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║${NC}          Stopping Settro Development Environment          ${BLUE}║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════════════════════╝${NC}"
echo ""

print_status "Stopping services..."

# Stop services
kill_by_pidfile "backend"
kill_by_pidfile "frontend"
kill_by_pidfile "ngrok"

# Fallback: kill by port
kill_port 3000 "backend"
kill_port 5173 "frontend"
kill_port 4040 "ngrok"

# Stop Docker
print_status "Stopping Docker services..."
docker-compose down
print_success "Docker services stopped"

# Clean up
rm -rf .pids/*.pid 2>/dev/null || true

echo ""
print_success "All services stopped"
echo ""
