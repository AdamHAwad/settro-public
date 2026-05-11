# Dashboard Implementation Task List

This document outlines all tasks required to make the Settro dashboard functional with real data from the backend.

## Current State Analysis

### Overview Page (frontend/src/components/dashboard/Overview.tsx)
- **Status**: Placeholder data with TODO comments
- **Mock Data**:
  - Stats: 127 conversations, 43 leads, 18 meetings, 2453 messages, 14.2% conversion rate
  - Recent activity feed with hardcoded timestamps
  - 500ms setTimeout to simulate loading
- **Needs**: Real-time stats and activity feed from backend

### Conversations Page (frontend/src/components/dashboard/Conversations.tsx)
- **Status**: "Coming Soon" placeholder
- **Needs**: Full conversation management interface with Instagram DM threads

### Leads Page (frontend/src/components/dashboard/Leads.tsx)
- **Status**: "Coming Soon" placeholder
- **Needs**: Lead management with scoring, filtering, and tracking

### Analytics Page (frontend/src/components/dashboard/Analytics.tsx)
- **Status**: "Coming Soon" placeholder
- **Needs**: Charts, graphs, and performance metrics visualization

---

## Phase 1: Backend API Development

### 1.1 Overview Statistics API
- [x] **Create endpoint**: `GET /api/dashboard/stats?client_id={id}` ✅ COMPLETED
- [ ] **Response schema**:
  ```json
  {
    "success": true,
    "data": {
      "totalConversations": 127,
      "activeLeads": 43,
      "bookedMeetings": 18,
      "messagesThisMonth": 2453,
      "conversionRate": 14.2,
      "avgResponseTime": "< 2 min"
    }
  }
  ```
- [ ] **Implementation details**:
  - Query conversations table for total count by client_id
  - Filter leads table for "active" status
  - Count meetings from bookings/calendar integrations
  - Count messages sent this month from conversation_messages table
  - Calculate conversion rate (leads → meetings ratio)
  - Calculate average response time from message timestamps

### 1.2 Recent Activity Feed API
- [x] **Create endpoint**: `GET /api/dashboard/activity?client_id={id}&limit=10` ✅ COMPLETED
- [ ] **Response schema**:
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "uuid",
        "type": "booking" | "new_lead" | "reply",
        "message": "New booking scheduled with @username",
        "timestamp": "2025-01-30T10:30:00Z",
        "metadata": {
          "instagram_username": "@username",
          "conversation_id": "uuid"
        }
      }
    ]
  }
  ```
- [ ] **Implementation details**:
  - Aggregate events from multiple sources (bookings, leads, conversations)
  - Order by timestamp DESC
  - Include relevant metadata for frontend display
  - Support pagination with limit/offset

### 1.3 Conversations List API
- [ ] **Create endpoint**: `GET /api/conversations?client_id={id}&status={all|active|archived}`
- [ ] **Response schema**:
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "uuid",
        "instagram_username": "@username",
        "instagram_user_id": "instagram_id",
        "last_message": "Thanks for reaching out!",
        "last_message_timestamp": "2025-01-30T10:30:00Z",
        "unread_count": 2,
        "status": "active" | "archived" | "booked",
        "lead_score": 85,
        "tags": ["interested", "follow-up"]
      }
    ],
    "pagination": {
      "total": 127,
      "page": 1,
      "limit": 20
    }
  }
  ```

### 1.4 Single Conversation Details API
- [ ] **Create endpoint**: `GET /api/conversations/{conversation_id}`
- [ ] **Response schema**:
  ```json
  {
    "success": true,
    "data": {
      "id": "uuid",
      "instagram_username": "@username",
      "instagram_user_id": "instagram_id",
      "profile_picture_url": "https://...",
      "status": "active",
      "lead_score": 85,
      "tags": ["interested"],
      "created_at": "2025-01-29T14:20:00Z",
      "messages": [
        {
          "id": "uuid",
          "sender": "user" | "bot",
          "message": "Hello! I'm interested in your service",
          "timestamp": "2025-01-29T14:20:00Z",
          "is_read": true
        }
      ]
    }
  }
  ```

### 1.5 Leads List API
- [ ] **Create endpoint**: `GET /api/leads?client_id={id}&status={all|new|contacted|qualified|meeting_booked|lost}`
- [ ] **Response schema**:
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "uuid",
        "instagram_username": "@username",
        "profile_picture_url": "https://...",
        "lead_score": 85,
        "status": "qualified",
        "contact_info": {
          "email": "user@example.com",
          "phone": "+1234567890"
        },
        "interest_level": "high",
        "conversation_id": "uuid",
        "created_at": "2025-01-29T14:20:00Z",
        "last_interaction": "2025-01-30T10:30:00Z",
        "notes": "Interested in premium package"
      }
    ],
    "pagination": {
      "total": 43,
      "page": 1,
      "limit": 20
    }
  }
  ```

### 1.6 Analytics Data API
- [ ] **Create endpoint**: `GET /api/analytics?client_id={id}&period={7d|30d|90d|1y}`
- [ ] **Response schema**:
  ```json
  {
    "success": true,
    "data": {
      "conversation_trends": {
        "labels": ["Jan 24", "Jan 25", "Jan 26", ...],
        "values": [12, 15, 18, 20, 17, 19, 23]
      },
      "conversion_funnel": {
        "conversations_started": 150,
        "leads_generated": 43,
        "meetings_booked": 18,
        "customers_acquired": 8
      },
      "response_times": {
        "avg_first_response": "< 2 min",
        "avg_response_time": "< 5 min",
        "response_rate": 98.5
      },
      "top_performing_messages": [
        {
          "message_type": "initial_greeting",
          "success_rate": 87.3,
          "total_sent": 150
        }
      ]
    }
  }
  ```

---

## Phase 2: Database Schema Updates

### 2.1 Verify/Create Required Tables

- [ ] **conversations table**:
  ```sql
  id UUID PRIMARY KEY
  client_id UUID REFERENCES clients(id)
  instagram_user_id VARCHAR
  instagram_username VARCHAR
  status VARCHAR (active, archived, booked)
  lead_score INT (0-100)
  tags JSONB
  created_at TIMESTAMP
  updated_at TIMESTAMP
  ```

- [ ] **conversation_messages table**:
  ```sql
  id UUID PRIMARY KEY
  conversation_id UUID REFERENCES conversations(id)
  sender VARCHAR (user, bot)
  message TEXT
  timestamp TIMESTAMP
  is_read BOOLEAN
  metadata JSONB
  ```

- [ ] **leads table**:
  ```sql
  id UUID PRIMARY KEY
  client_id UUID REFERENCES clients(id)
  conversation_id UUID REFERENCES conversations(id)
  instagram_username VARCHAR
  instagram_user_id VARCHAR
  profile_picture_url TEXT
  lead_score INT (0-100)
  status VARCHAR (new, contacted, qualified, meeting_booked, lost)
  contact_info JSONB
  interest_level VARCHAR (low, medium, high)
  notes TEXT
  created_at TIMESTAMP
  last_interaction TIMESTAMP
  ```

- [ ] **meetings/bookings table**:
  ```sql
  id UUID PRIMARY KEY
  client_id UUID REFERENCES clients(id)
  lead_id UUID REFERENCES leads(id)
  conversation_id UUID REFERENCES conversations(id)
  meeting_time TIMESTAMP
  calendly_event_id VARCHAR
  status VARCHAR (scheduled, completed, cancelled, no_show)
  created_at TIMESTAMP
  ```

- [ ] **activity_events table** (for recent activity feed):
  ```sql
  id UUID PRIMARY KEY
  client_id UUID REFERENCES clients(id)
  event_type VARCHAR (booking, new_lead, reply, conversation_started)
  message TEXT
  metadata JSONB
  created_at TIMESTAMP
  ```

### 2.2 Create Database Indexes
- [ ] Index on `conversations.client_id` for fast filtering
- [ ] Index on `conversation_messages.conversation_id` for message queries
- [ ] Index on `leads.client_id` and `leads.status` for filtering
- [ ] Index on `activity_events.client_id` and `activity_events.created_at` for activity feed

---

## Phase 3: Frontend Implementation

### 3.1 Overview Page Updates
**File**: `frontend/src/components/dashboard/Overview.tsx`

- [x] **Remove mock data** (lines 36-72) ✅ COMPLETED
- [x] **Create API service function**: ✅ COMPLETED
  ```typescript
  // frontend/src/services/dashboardApi.ts
  export async function fetchDashboardStats(clientId: string) {
    const response = await fetch(
      `${import.meta.env.VITE_BACKEND_URL}/api/dashboard/stats?client_id=${clientId}`
    );
    return response.json();
  }

  export async function fetchRecentActivity(clientId: string, limit = 10) {
    const response = await fetch(
      `${import.meta.env.VITE_BACKEND_URL}/api/dashboard/activity?client_id=${clientId}&limit=${limit}`
    );
    return response.json();
  }
  ```

- [x] **Update useEffect to fetch real data**: ✅ COMPLETED
  ```typescript
  useEffect(() => {
    if (!user) return;

    const loadDashboardData = async () => {
      try {
        setIsLoading(true);

        // Get client_id from settings
        const settingsResponse = await fetch(
          `${import.meta.env.VITE_BACKEND_URL}/api/settings?user_id=${user.id}`
        );
        const settingsData = await settingsResponse.json();
        const clientId = settingsData.data?.id;

        if (!clientId) {
          throw new Error('No client ID found');
        }

        // Fetch stats and activity in parallel
        const [statsData, activityData] = await Promise.all([
          fetchDashboardStats(clientId),
          fetchRecentActivity(clientId)
        ]);

        if (statsData.success) {
          setStats(statsData.data);
        }

        if (activityData.success) {
          setRecentActivity(activityData.data);
        }
      } catch (error) {
        console.error('Failed to load dashboard data:', error);
        // TODO: Show error toast/notification
      } finally {
        setIsLoading(false);
      }
    };

    loadDashboardData();
  }, [user]);
  ```

- [x] **Add error state and error UI** ✅ COMPLETED
- [x] **Add empty state for when no data exists** ✅ COMPLETED (shows "No recent activity" when empty)
- [ ] **Add auto-refresh every 30 seconds** (optional, using setInterval) - TODO for future enhancement

### 3.2 Conversations Page Implementation
**File**: `frontend/src/components/dashboard/Conversations.tsx`

- [ ] **Replace "Coming Soon" placeholder with functional UI**
- [ ] **Add conversation list view**:
  - Search/filter bar at top
  - List of conversations with avatar, username, last message preview
  - Status badges (active, archived, booked)
  - Lead score indicator
  - Timestamp of last message
  - Unread count badge

- [ ] **Add conversation detail view** (split view or modal):
  - Instagram profile info (avatar, username)
  - Full message thread
  - Status dropdown (active, archived, booked)
  - Tags input
  - Notes section
  - Action buttons (archive, mark as lead, schedule meeting)

- [ ] **Add filters/tabs**:
  - All conversations
  - Active
  - Archived
  - Booked

- [ ] **Implement real-time updates** (WebSocket or polling):
  - New messages appear immediately
  - Conversation status updates in real-time

- [ ] **Add pagination or infinite scroll**

### 3.3 Leads Page Implementation
**File**: `frontend/src/components/dashboard/Leads.tsx`

- [ ] **Replace "Coming Soon" placeholder with functional UI**
- [ ] **Add leads table/grid view**:
  - Lead score (visual indicator like progress bar or badge)
  - Instagram username with avatar
  - Status (new, contacted, qualified, meeting_booked, lost)
  - Interest level (high, medium, low)
  - Last interaction timestamp
  - Contact info (email, phone if available)
  - Action buttons (view conversation, schedule meeting, mark as lost)

- [ ] **Add filtering**:
  - By status dropdown
  - By lead score range (slider)
  - By interest level
  - By date range

- [ ] **Add sorting**:
  - By lead score (highest first)
  - By last interaction (most recent first)
  - By created date

- [ ] **Add lead detail modal/drawer**:
  - Full lead information
  - Notes section
  - Conversation history link
  - Status change actions

- [ ] **Add bulk actions**:
  - Select multiple leads
  - Bulk status change
  - Bulk export

### 3.4 Analytics Page Implementation
**File**: `frontend/src/components/dashboard/Analytics.tsx`

- [ ] **Replace "Coming Soon" placeholder with functional UI**
- [ ] **Install charting library** (recharts or chart.js):
  ```bash
  npm install recharts
  ```

- [ ] **Add time period selector** (7 days, 30 days, 90 days, 1 year)

- [ ] **Add conversation trends chart**:
  - Line chart showing conversations over time
  - Area chart alternative

- [ ] **Add conversion funnel visualization**:
  - Funnel chart or horizontal bar chart
  - Showing: Conversations → Leads → Meetings → Customers
  - Display conversion rates at each stage

- [ ] **Add response time metrics card**:
  - Average first response time
  - Average response time
  - Response rate percentage

- [ ] **Add top performing messages section**:
  - Table showing message types and success rates
  - Success rate visualization

- [ ] **Add export functionality**:
  - Export as PDF report
  - Export raw data as CSV

---

## Phase 4: API Service Layer

### 4.1 Create Centralized API Service
**File**: `frontend/src/services/dashboardApi.ts`

- [ ] Create all API functions:
  - `fetchDashboardStats(clientId)`
  - `fetchRecentActivity(clientId, limit)`
  - `fetchConversations(clientId, status, page, limit)`
  - `fetchConversationDetails(conversationId)`
  - `updateConversationStatus(conversationId, status)`
  - `updateConversationTags(conversationId, tags)`
  - `fetchLeads(clientId, filters, page, limit)`
  - `updateLeadStatus(leadId, status)`
  - `fetchAnalytics(clientId, period)`

- [ ] Add TypeScript interfaces for all response types
- [ ] Add error handling wrapper
- [ ] Add request interceptor for auth headers (if needed)

---

## Phase 5: Real-time Features

### 5.1 WebSocket Setup (Optional but Recommended)
- [ ] **Set up WebSocket server** on backend
- [ ] **Create WebSocket connection in frontend**:
  ```typescript
  // frontend/src/services/websocket.ts
  class DashboardWebSocket {
    connect(clientId: string) {
      // Connect to ws://backend/ws/dashboard?client_id={id}
    }

    onNewMessage(callback) {
      // Handle new message events
    }

    onStatsUpdate(callback) {
      // Handle stats update events
    }
  }
  ```

- [ ] **Integrate WebSocket into dashboard components**:
  - Auto-update stats when new messages arrive
  - Update conversation list in real-time
  - Show toast notification for new leads/bookings

### 5.2 Polling Fallback
- [ ] If WebSocket not implemented, add polling:
  - Poll every 30 seconds for stats updates
  - Poll every 10 seconds for new conversations when on Conversations tab
  - Use `setInterval` with cleanup on unmount

---

## Phase 6: Error Handling & Loading States

### 6.1 Error Handling
- [ ] **Add error boundary component** for dashboard pages
- [ ] **Add error toast notifications** using shadcn/ui Toast
- [ ] **Add retry logic** for failed API calls:
  ```typescript
  async function fetchWithRetry(url, retries = 3) {
    for (let i = 0; i < retries; i++) {
      try {
        return await fetch(url);
      } catch (error) {
        if (i === retries - 1) throw error;
        await new Promise(r => setTimeout(r, 1000 * (i + 1)));
      }
    }
  }
  ```

- [ ] **Add offline detection**:
  - Show banner when user is offline
  - Queue actions when offline, sync when back online

### 6.2 Loading States
- [ ] **Overview page**: Skeleton loaders for stat cards and activity feed
- [ ] **Conversations page**: Skeleton loaders for conversation list and messages
- [ ] **Leads page**: Skeleton loaders for leads table
- [ ] **Analytics page**: Skeleton loaders for charts

- [ ] Use shadcn/ui Skeleton component:
  ```tsx
  import { Skeleton } from '@/components/ui/skeleton';

  {isLoading ? (
    <Skeleton className="h-32 w-full" />
  ) : (
    <Card>{/* Real content */}</Card>
  )}
  ```

### 6.3 Empty States
- [ ] **No conversations**: Show empty state with CTA to check Instagram setup
- [ ] **No leads**: Show empty state with tips on getting first leads
- [ ] **No data in analytics**: Show message explaining data collection

---

## Phase 7: Data Persistence & Caching

### 7.1 Implement Caching Strategy
- [ ] **Use React Query (TanStack Query)** for data fetching and caching:
  ```bash
  npm install @tanstack/react-query
  ```

- [ ] **Set up QueryClient**:
  ```typescript
  // frontend/src/main.tsx
  import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30000, // 30 seconds
        cacheTime: 5 * 60 * 1000, // 5 minutes
      },
    },
  });
  ```

- [ ] **Convert API calls to React Query hooks**:
  ```typescript
  // frontend/src/hooks/useDashboardStats.ts
  import { useQuery } from '@tanstack/react-query';

  export function useDashboardStats(clientId: string) {
    return useQuery({
      queryKey: ['dashboardStats', clientId],
      queryFn: () => fetchDashboardStats(clientId),
      enabled: !!clientId,
      refetchInterval: 30000, // Auto-refetch every 30 seconds
    });
  }
  ```

---

## Phase 8: Testing

### 8.1 Backend API Testing
- [ ] Write unit tests for each API endpoint
- [ ] Test error cases (invalid client_id, database errors)
- [ ] Test pagination and filtering
- [ ] Test performance with large datasets

### 8.2 Frontend Component Testing
- [ ] Test Overview page renders with real data
- [ ] Test error states and loading states
- [ ] Test empty states
- [ ] Test user interactions (filtering, sorting, status changes)

### 8.3 Integration Testing
- [ ] Test full flow: user logs in → sees dashboard → views conversations → updates lead status
- [ ] Test real-time updates (if WebSocket implemented)

---

## Phase 9: Performance Optimization

### 9.1 Frontend Optimization
- [ ] **Lazy load dashboard tabs**:
  ```typescript
  const Overview = lazy(() => import('./dashboard/Overview'));
  const Conversations = lazy(() => import('./dashboard/Conversations'));
  ```

- [ ] **Virtualize long lists** (react-window or react-virtual):
  - Virtualize conversation list if > 50 items
  - Virtualize leads table if > 50 items

- [ ] **Optimize re-renders**:
  - Use `React.memo` for expensive components
  - Use `useMemo` for expensive calculations
  - Use `useCallback` for event handlers

### 9.2 Backend Optimization
- [ ] **Add database query optimization**:
  - Use proper indexes
  - Use JOIN instead of multiple queries
  - Add query result caching (Redis)

- [ ] **Add API response caching**:
  - Cache dashboard stats for 30 seconds
  - Cache analytics data for 5 minutes

---

## Phase 10: Documentation

### 10.1 API Documentation
- [ ] Document all API endpoints in separate API_DOCS.md
- [ ] Include request/response examples
- [ ] Document error codes

### 10.2 Frontend Documentation
- [ ] Document dashboard component architecture
- [ ] Add JSDoc comments to API service functions
- [ ] Document state management approach

---

## Priority Levels

### High Priority (MVP)
1. Phase 1.1 - Overview Statistics API
2. Phase 1.2 - Recent Activity Feed API
3. Phase 3.1 - Overview Page Updates
4. Phase 6.1 - Error Handling
5. Phase 6.2 - Loading States

### Medium Priority
1. Phase 1.3 - Conversations List API
2. Phase 1.4 - Single Conversation Details API
3. Phase 3.2 - Conversations Page Implementation
4. Phase 4.1 - Centralized API Service
5. Phase 6.3 - Empty States

### Low Priority (Future Enhancements)
1. Phase 1.5 - Leads List API
2. Phase 1.6 - Analytics Data API
3. Phase 3.3 - Leads Page Implementation
4. Phase 3.4 - Analytics Page Implementation
5. Phase 5 - Real-time Features
6. Phase 7 - Data Persistence & Caching
7. Phase 9 - Performance Optimization

---

## Estimated Timeline

- **Phase 1 & 2 (Backend)**: 3-5 days
- **Phase 3 (Frontend Overview)**: 2-3 days
- **Phase 3 (Frontend Conversations)**: 3-4 days
- **Phase 3 (Frontend Leads & Analytics)**: 4-5 days
- **Phase 4-6 (Polish & Error Handling)**: 2-3 days
- **Phase 7-9 (Optimization)**: 2-3 days
- **Phase 10 (Documentation)**: 1-2 days

**Total Estimated Time**: 17-25 days

---

## Next Steps

1. Review this task list with the team
2. Prioritize phases based on business needs
3. Start with Phase 1.1 and 1.2 (Overview APIs)
4. Set up database tables (Phase 2)
5. Implement Overview page with real data (Phase 3.1)
6. Iterate and add remaining features

---

*Last Updated: 2025-01-30*
