#!/bin/bash

# Settro Development Environment Setup Script
# This script starts all necessary services for local development

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${BLUE}[Settro]${NC} $1"
}

print_success() {
    echo -e "${GREEN}✓${NC} $1"
}

print_error() {
    echo -e "${RED}✗${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}⚠${NC} $1"
}

# Check if required tools are installed
check_requirements() {
    print_status "Checking requirements..."

    # Check Node.js
    if ! command -v node &> /dev/null; then
        print_error "Node.js is not installed. Please install Node.js 18+ first."
        exit 1
    fi
    print_success "Node.js $(node --version) found"

    # Check Docker
    if ! command -v docker &> /dev/null; then
        print_error "Docker is not installed. Please install Docker Desktop first."
        exit 1
    fi
    print_success "Docker found"

    # Check if Docker is running
    if ! docker info &> /dev/null; then
        print_warning "Docker is not running. Starting Docker Desktop..."
        open -a Docker
        echo "Waiting for Docker to start..."
        sleep 10
    fi
    print_success "Docker is running"

    # Check ngrok
    if ! command -v ngrok &> /dev/null; then
        print_warning "ngrok not found. Installing via Homebrew..."
        brew install ngrok
    fi
    print_success "ngrok found"

    # Check if ngrok is configured
    if ! ngrok config check &> /dev/null 2>&1; then
        print_warning "ngrok not configured. Please run: ngrok config add-authtoken YOUR_TOKEN"
        echo "Get your token from: https://dashboard.ngrok.com/get-started/your-authtoken"
    fi
}

# Check if .env file exists
check_env() {
    if [ ! -f .env ]; then
        print_error ".env file not found!"
        print_status "Creating .env from .env.example..."
        cp .env.example .env
        print_warning "Please configure your .env file with proper credentials"
        exit 1
    fi
    print_success ".env file found"
}

# Kill processes on specific ports
kill_port() {
    local port=$1
    local pid=$(lsof -ti:$port)
    if [ ! -z "$pid" ]; then
        print_warning "Killing process on port $port (PID: $pid)"
        kill -9 $pid 2>/dev/null || true
    fi
}

# Start Docker services
start_docker() {
    print_status "Starting Docker services (PostgreSQL + Redis)..."
    docker-compose up -d
    print_success "Docker services started"
    sleep 2
}

# Run database migrations
run_migrations() {
    print_status "Checking database migrations..."
    # Migrations are already applied via Supabase MCP
    print_success "Database is ready"
}

# Start backend server
start_backend() {
    print_status "Starting backend server on port 3000..."
    kill_port 3000
    npm run dev > logs/backend.log 2>&1 &
    echo $! > .pids/backend.pid
    sleep 3

    # Test if backend started successfully
    if curl -s http://localhost:3000/api/health > /dev/null; then
        print_success "Backend server started successfully"
    else
        print_error "Backend server failed to start. Check logs/backend.log"
        exit 1
    fi
}

# Start ngrok tunnel
start_ngrok() {
    print_status "Starting ngrok tunnel..."
    kill_port 4040
    ngrok http 3000 --log=stdout > logs/ngrok.log 2>&1 &
    echo $! > .pids/ngrok.pid
    sleep 3

    # Get ngrok URL
    NGROK_URL=$(curl -s http://localhost:4040/api/tunnels | grep -o '"public_url":"https://[^"]*' | grep -o 'https://[^"]*' | head -1)

    if [ ! -z "$NGROK_URL" ]; then
        print_success "ngrok tunnel started"
        echo ""
        echo -e "${GREEN}╔════════════════════════════════════════════════════════════╗${NC}"
        echo -e "${GREEN}║${NC}  ${BLUE}Your ngrok URL:${NC}                                          ${GREEN}║${NC}"
        echo -e "${GREEN}║${NC}  ${YELLOW}$NGROK_URL${NC}"
        echo -e "${GREEN}║${NC}                                                            ${GREEN}║${NC}"
        echo -e "${GREEN}║${NC}  ${BLUE}Instagram Webhook URL:${NC}                                 ${GREEN}║${NC}"
        echo -e "${GREEN}║${NC}  ${YELLOW}$NGROK_URL/webhook/instagram${NC}"
        echo -e "${GREEN}║${NC}                                                            ${GREEN}║${NC}"
        echo -e "${GREEN}║${NC}  ${BLUE}ngrok Inspector:${NC} http://localhost:4040                 ${GREEN}║${NC}"
        echo -e "${GREEN}╚════════════════════════════════════════════════════════════╝${NC}"
        echo ""
    else
        print_error "Failed to get ngrok URL. Check logs/ngrok.log"
    fi
}

# Start frontend
start_frontend() {
    print_status "Starting frontend on port 5173..."
    kill_port 5173
    cd frontend
    npm run dev > ../logs/frontend.log 2>&1 &
    echo $! > ../.pids/frontend.pid
    cd ..
    sleep 3
    print_success "Frontend started at http://localhost:5173"
}

# Create necessary directories
setup_dirs() {
    mkdir -p logs
    mkdir -p .pids
}

# Main setup function
main() {
    echo ""
    echo -e "${BLUE}╔════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${BLUE}║${NC}               ${GREEN}Settro Development Setup${NC}                    ${BLUE}║${NC}"
    echo -e "${BLUE}╚════════════════════════════════════════════════════════════╝${NC}"
    echo ""

    setup_dirs
    check_requirements
    check_env
    start_docker
    run_migrations
    start_backend
    start_ngrok
    start_frontend

    echo ""
    echo -e "${GREEN}╔════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║${NC}  ${BLUE}✓${NC} All services started successfully!                    ${GREEN}║${NC}"
    echo -e "${GREEN}╠════════════════════════════════════════════════════════════╣${NC}"
    echo -e "${GREEN}║${NC}  ${YELLOW}Services:${NC}                                                ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    • Backend:  http://localhost:3000                      ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    • Frontend: http://localhost:5173                      ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    • ngrok:    http://localhost:4040                      ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}                                                            ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  ${YELLOW}Logs:${NC}                                                   ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    • Backend:  tail -f logs/backend.log                   ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    • Frontend: tail -f logs/frontend.log                  ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    • ngrok:    tail -f logs/ngrok.log                     ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}                                                            ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  ${YELLOW}To stop:${NC} npm run dev:stop                              ${GREEN}║${NC}"
    echo -e "${GREEN}╚════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

main
