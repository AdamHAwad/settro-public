#!/bin/bash
# Phase-Aware Progressive Prompting System Test
# This script tests a complete conversation flow through all phases

set -e

BASE_URL="http://localhost:3000"
echo "🚀 Testing Phase-Aware Progressive Prompting System"
echo "=================================================="
echo ""

# Test 1: Start simulator conversation
echo "📝 Test 1: Starting simulator conversation..."
RESPONSE=$(curl -s -X POST "$BASE_URL/api/simulator/start" \
  -H "Content-Type: application/json" \
  -d '{
    "offering_type": "coaching",
    "offer_name": "Business Growth Accelerator",
    "offer_description": "12-week program to scale your business to 6 figures",
    "target_audience": "entrepreneurs making $50k-$200k/year",
    "price_range": "$5000-$15000"
  }' || echo '{"error": "Failed to start conversation"}')

CONV_ID=$(echo "$RESPONSE" | jq -r '.data.conversation_id // empty')

if [ -z "$CONV_ID" ]; then
  echo "❌ Failed to start conversation"
  echo "Response: $RESPONSE"
  exit 1
fi

echo "✅ Conversation started: $CONV_ID"
echo ""

# Test 2: Opening Phase (Messages 1-3)
echo "📝 Test 2: Opening Phase - Building rapport..."
echo "User: Hey, I saw your post about scaling businesses"

curl -s -X POST "$BASE_URL/api/simulator/$CONV_ID/message" \
  -H "Content-Type: application/json" \
  -d '{"message": "Hey, I saw your post about scaling businesses"}' | jq -r '.data.bot_response // "No response"'

echo ""
sleep 2

# Test 3: Discovery Phase - Current Situation
echo "📝 Test 3: Discovery Phase - Current situation..."
echo "User: Yeah, I run an online coaching business"

curl -s -X POST "$BASE_URL/api/simulator/$CONV_ID/message" \
  -H "Content-Type: application/json" \
  -d '{"message": "Yeah, I run an online coaching business"}' | jq -r '.data.bot_response // "No response"'

echo ""
sleep 2

# Test 4: Discovery - Desired Outcome
echo "📝 Test 4: Discovery Phase - Desired outcome..."
echo "User: I want to hit 6 figures this year, currently at around 80k"

curl -s -X POST "$BASE_URL/api/simulator/$CONV_ID/message" \
  -H "Content-Type: application/json" \
  -d '{"message": "I want to hit 6 figures this year, currently at around 80k"}' | jq -r '.data.bot_response // "No response"'

echo ""
sleep 2

# Test 5: Discovery - Timeline
echo "📝 Test 5: Discovery Phase - Timeline..."
echo "User: Been stuck at this revenue level for about 6 months now"

curl -s -X POST "$BASE_URL/api/simulator/$CONV_ID/message" \
  -H "Content-Type: application/json" \
  -d '{"message": "Been stuck at this revenue level for about 6 months now"}' | jq -r '.data.bot_response // "No response"'

echo ""
sleep 2

# Test 6: Discovery - Obstacles
echo "📝 Test 6: Discovery Phase - What they've tried..."
echo "User: I've tried hiring a marketing agency and running ads, but nothing really worked"

curl -s -X POST "$BASE_URL/api/simulator/$CONV_ID/message" \
  -H "Content-Type: application/json" \
  -d '{"message": "I have tried hiring a marketing agency and running ads, but nothing really worked"}' | jq -r '.data.bot_response // "No response"'

echo ""
sleep 2

# Test 7: Discovery - Urgency
echo "📝 Test 7: Discovery Phase - Urgency..."
echo "User: I really need to figure this out soon, my lease is up in 3 months"

curl -s -X POST "$BASE_URL/api/simulator/$CONV_ID/message" \
  -H "Content-Type: application/json" \
  -d '{"message": "I really need to figure this out soon, my lease is up in 3 months"}' | jq -r '.data.bot_response // "No response"'

echo ""
sleep 2

# Test 8: Discovery - Resources
echo "📝 Test 8: Discovery Phase - Resources/Budget..."
echo "User: I can invest if it actually works, ready to go all in"

curl -s -X POST "$BASE_URL/api/simulator/$CONV_ID/message" \
  -H "Content-Type: application/json" \
  -d '{"message": "I can invest if it actually works, ready to go all in"}' | jq -r '.data.bot_response // "No response"'

echo ""
sleep 2

# Test 9: Get conversation details to check phase
echo "📝 Test 9: Checking conversation metadata and phase progression..."
DETAILS=$(curl -s "$BASE_URL/api/simulator/$CONV_ID")

echo "$DETAILS" | jq '.data | {
  state: .state,
  message_count: .messages | length,
  conversation_metadata: .conversation_metadata,
  lead_score: .lead_score
}'

echo ""
echo "=================================================="
echo "✅ Phase-Aware System Test Complete!"
echo ""
echo "Expected Results:"
echo "- Phase should progress from 'opening' → 'discovery' → 'challenge' or 'offering'"
echo "- Discovery checklist should show items marked as completed"
echo "- Qualification signals should show positive signals detected"
echo "- Qualification score should be >= 4 (qualified)"
echo "- Bot should offer the call/program after discovering needs"
