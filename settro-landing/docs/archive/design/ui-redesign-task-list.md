# Settro UI Redesign - Comprehensive Task List
## Complete Transformation to Magic UI Aesthetic

**Created:** 2025-10-29
**Status:** Planning Phase
**Target:** Transform Settro into a modern, polished SaaS application with Magic UI design patterns

---

## Executive Summary

This document outlines the complete UI redesign for Settro, transforming it from its current functional dark theme to a sophisticated, enterprise-grade SaaS application matching the Magic UI aesthetic. The redesign encompasses 25 components across 5 major phases, requiring approximately **60-75 hours** of implementation time.

### Scope Overview

- **25 Components** to redesign/rebuild
- **100+ Tasks** broken down into actionable items
- **5 Implementation Phases** from foundation to polish
- **20+ shadcn/ui Components** to install and integrate
- **Zero Functionality Loss** - All existing features preserved

### Design Transformation Goals

**From:**
- Dark theme with gray backgrounds (gray-900, gray-800)
- Blue-to-purple gradient accents
- Moderate typography scale
- Functional but basic UI

**To:**
- Pure black background (#000000)
- 2-3x larger typography (96px hero headings)
- Generous spacing and breathing room
- Professional shadcn/ui components
- Smooth Framer Motion animations
- Enterprise-grade polish

---

## Component Inventory

### Already Installed (Phase 1 Complete)
✅ Located in `<repo>/frontend/src/components/ui/`

- **button.tsx** - Multiple variants (default, secondary, destructive, outline, ghost, link)
- **card.tsx** - Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter
- **badge.tsx** - Badge variants (default, secondary, destructive, outline)
- **separator.tsx** - Horizontal/vertical dividers
- **switch.tsx** - Toggle switches

### Need to Install

#### Forms & Inputs (Phase 2)
- **form** - Form handling with validation (React Hook Form integration)
- **input** - Text input fields
- **textarea** - Multi-line text input
- **label** - Form labels
- **select** - Dropdown selections
- **checkbox** - Checkbox inputs
- **radio-group** - Radio button groups

#### Navigation & Layout (Phase 3)
- **sidebar** - Modern sidebar component (PRIORITY for dashboard)
- **tabs** - Tab navigation (alternative to vertical sidebar)
- **navigation-menu** - Advanced navigation
- **breadcrumb** - Navigation breadcrumbs

#### Feedback & Overlays (Phase 4)
- **sonner** - Toast notifications (replace alerts)
- **dialog** - Modal dialogs
- **alert-dialog** - Confirmation dialogs
- **popover** - Contextual popovers
- **tooltip** - Hover tooltips

#### Data Display (Phase 5)
- **chart** - Data visualization (Recharts wrapper)
- **table** - Data tables
- **pagination** - Table pagination
- **progress** - Progress bars (for onboarding)
- **skeleton** - Loading skeletons
- **avatar** - User avatars
- **scroll-area** - Custom scrollbars

#### Advanced (Future)
- **calendar** - Date pickers (if needed for booking features)
- **combobox** - Searchable select
- **command** - Command palette
- **dropdown-menu** - Context menus

---

## Phase 1: Foundation & Setup (COMPLETE ✅)

**Time Estimate:** Complete
**Status:** Already done in SHADCN_SETUP_COMPLETE.md

### T001: Configure shadcn/ui ✅
- **Status:** Complete
- **Components:** Base configuration
- **File:** `frontend/components.json`
- **Changes:**
  - Configured @shadcn registry
  - Set up path aliases (@/components)
  - Configured Tailwind with CSS variables

### T002: Install Core Components ✅
- **Status:** Complete
- **Components:** button, card, badge, separator, switch
- **Changes:**
  - All components installed and tested
  - Demo page created at `/shadcn-demo`

### T003: Configure Pure Black Theme ✅
- **Status:** Complete
- **File:** `frontend/src/index.css`
- **Changes:**
  - Background: #000000 (pure black)
  - Foreground: #FAFAFA (near white)
  - All shadcn CSS variables configured

---

## Phase 2: Landing Page Redesign (Hero.tsx)

**Time Estimate:** 8-10 hours
**Priority:** HIGH
**File:** `<repo>/frontend/src/components/Hero.tsx`

### Foundation Tasks

#### T010: Install Required Components
- **shadcn components needed:** input, sonner
- **Estimated complexity:** Low
- **Installation command:**
  ```bash
  npx shadcn@latest add input sonner --cwd <repo>/frontend --yes
  ```
- **Post-install:** Move from `frontend/@/` to `frontend/src/components/ui/`

#### T011: Update Background & Base Styles
- **Current file:** `Hero.tsx:80-86`
- **Estimated complexity:** Low
- **Key changes:**
  - Replace `bg-gradient-to-b from-gray-900 via-gray-800 to-gray-900` with `bg-black`
  - Update background effects to be more subtle
  - Remove heavy gradient overlays
  - Keep decorative blur elements but make them more subtle

### Navigation Section

#### T012: Redesign Navigation Bar
- **Current file:** `Hero.tsx:88-135`
- **shadcn components needed:** button (already installed)
- **Estimated complexity:** Medium
- **Key changes:**
  - Simplify navigation to match Magic UI minimal style
  - Update Logo component to text-only or minimal icon
  - Replace custom button styles with shadcn Button variants
  - Add proper hover states and transitions
  - Ensure auth-aware button display works correctly
- **Typography:**
  - Nav links: 14px, font-weight 400
  - Buttons: Use Button component with variant="outline" for secondary, variant="default" for primary

#### T013: Add Subscription Error Banner
- **Current file:** `Hero.tsx:15-35` (logic already exists)
- **shadcn components needed:** alert (need to install)
- **Estimated complexity:** Low
- **Key changes:**
  - Replace current error display with shadcn Alert component
  - Use Alert variant="destructive"
  - Add dismiss functionality
  - Position at top of page with proper z-index

### Hero Section

#### T014: Redesign Hero Heading
- **Current file:** `Hero.tsx:137-205`
- **shadcn components needed:** badge (already installed)
- **Estimated complexity:** Medium
- **Key changes:**
  - **Announcement badge:** Use shadcn Badge with sparkle emoji
  - **Heading typography:** Increase to 96px, font-weight 500
  - **Line breaks:** Split heading into 2-3 lines for impact
  - **Spacing:** Increase vertical spacing significantly (py-24 or py-32)
- **Example structure:**
  ```tsx
  <Badge variant="outline" className="mb-8">
    ✨ Introducing Settro - Early Access
  </Badge>
  <h1 className="text-[96px] font-medium leading-none">
    Automate Instagram DMs
    with AI that books calls.
  </h1>
  ```

#### T015: Redesign Hero Subtitle & CTA
- **Current file:** `Hero.tsx:206-230`
- **shadcn components needed:** button (already installed)
- **Estimated complexity:** Low
- **Key changes:**
  - Increase subtitle font size (18-20px)
  - Add more line-height for readability
  - Update primary CTA to shadcn Button with arrow icon
  - Center align all content
  - Add generous spacing (gap-8 or gap-12)

#### T016: Update Hero Visual/Mockup
- **Current file:** `Hero.tsx:244-371` (Instagram chat mockup)
- **Estimated complexity:** Medium
- **Key changes:**
  - Redesign mockup container with pure black background
  - Update chat bubbles to match new aesthetic
  - Improve animation timing and smoothness
  - Ensure mockup is responsive
  - Consider using shadcn Card for mockup container

### Features Section

#### T017: Redesign Features Grid
- **Current file:** `Hero.tsx:377-476`
- **shadcn components needed:** card (already installed)
- **Estimated complexity:** Medium
- **Key changes:**
  - Replace custom feature cards with shadcn Card components
  - Use 3-column grid (responsive to 1-column on mobile)
  - Update card styling: dark background, subtle border
  - Add icon backgrounds with accent colors
  - Increase spacing between cards (gap-8)
  - Update typography hierarchy within cards
- **Card structure:**
  ```tsx
  <Card className="bg-black border-gray-800">
    <CardHeader>
      <div className="w-12 h-12 bg-purple-500/10 rounded-lg flex items-center justify-center mb-4">
        {icon}
      </div>
      <CardTitle>Feature Title</CardTitle>
    </CardHeader>
    <CardContent>
      <CardDescription>Feature description...</CardDescription>
    </CardContent>
  </Card>
  ```

### How It Works Section

#### T018: Redesign Process Steps
- **Current file:** `Hero.tsx:481-574`
- **shadcn components needed:** card, badge
- **Estimated complexity:** Medium
- **Key changes:**
  - Update step numbers with shadcn Badge (variant="outline")
  - Improve vertical spacing between steps
  - Use larger typography for step titles
  - Add subtle connecting lines between steps (optional)
  - Update to 4-column grid on desktop

### Pricing Section

#### T019: Redesign Pricing Header
- **Current file:** `Hero.tsx:580-607`
- **shadcn components needed:** None (typography only)
- **Estimated complexity:** Low
- **Key changes:**
  - Update section label to uppercase small caps (12px, letter-spacing wide)
  - Increase heading size (48-60px)
  - Update subtitle with bold inline emphasis
  - Center align all content
  - Add generous vertical padding (py-24)

#### T020: Add Monthly/Annual Toggle
- **Current file:** Need to add before pricing cards
- **shadcn components needed:** switch (already installed), badge
- **Estimated complexity:** Low
- **Key changes:**
  - Add Switch component for Monthly/Annual selection
  - Add "2 MONTHS FREE ✨" badge next to Annual option
  - Implement state management for pricing toggle
  - Update pricing display based on selection
- **Example:**
  ```tsx
  <div className="flex items-center justify-center gap-4 mb-12">
    <span className={monthly ? "font-semibold" : ""}>Monthly</span>
    <Switch checked={!monthly} onCheckedChange={setAnnual} />
    <span className={!monthly ? "font-semibold" : ""}>Annual</span>
    <Badge>2 MONTHS FREE ✨</Badge>
  </div>
  ```

#### T021: Redesign Pricing Cards
- **Current file:** `Hero.tsx:613-854`
- **shadcn components needed:** card, button, separator
- **Estimated complexity:** High
- **Dependencies:** T010, T020
- **Key changes:**
  - Replace custom pricing cards with shadcn Card components
  - 4-column responsive grid (2 columns on tablet, 1 on mobile)
  - **Card structure:**
    - Plan name (large, bold)
    - Brief description (muted text)
    - Price (very large, 48px+)
    - shadcn Button (full-width, "Subscribe" CTA)
    - Separator
    - Feature list with green checkmarks
  - **Premium plan:** Add golden/orange border (`border-amber-500/50`)
  - Update feature checkmarks to use green circular icons
  - Ensure existing authentication flow preserved (`handleGetStarted` function)
- **Card example:**
  ```tsx
  <Card className="bg-black border-gray-800 hover:border-gray-700 transition-colors">
    <CardHeader>
      <CardTitle className="text-2xl">Growth</CardTitle>
      <CardDescription>For growing businesses</CardDescription>
    </CardHeader>
    <CardContent>
      <div className="mb-6">
        <span className="text-5xl font-bold">$79</span>
        <span className="text-muted-foreground ml-2">/ month</span>
      </div>
      <Button className="w-full" onClick={() => handleGetStarted(productId)}>
        Subscribe →
      </Button>
      <Separator className="my-6" />
      <ul className="space-y-3">
        <li className="flex items-center gap-2">
          <Check className="w-5 h-5 text-green-500" />
          <span>10,000 messages/month</span>
        </li>
        {/* More features */}
      </ul>
    </CardContent>
  </Card>
  ```

### Social Proof Section

#### T022: Add Social Proof Section
- **Current file:** Need to add new section after hero, before pricing
- **shadcn components needed:** None (CSS/typography only)
- **Estimated complexity:** Low
- **Key changes:**
  - Add "TRUSTED BY TEAMS FROM AROUND THE WORLD" heading
  - Display existing social proof stats (500+ conversations, 50+ hours saved, 85% response rate)
  - Alternative: Show company logos if available
  - Horizontal layout with even spacing
  - Monochrome/grayscale treatment
  - Slight opacity for subtle effect
- **Location:** Insert around line 376 (before features section)

### Waitlist Section

#### T023: Redesign Waitlist Form
- **Current file:** `Hero.tsx:856-905`
- **shadcn components needed:** input, button, sonner
- **Estimated complexity:** Medium
- **Dependencies:** T010
- **Key changes:**
  - Replace custom input with shadcn Input component
  - Update form styling to match pure black theme
  - Use shadcn Button for submit
  - Replace success/error alerts with Sonner toast notifications
  - Add form validation states
  - Improve loading state display
- **Example:**
  ```tsx
  <form onSubmit={handleSubmit} className="flex gap-4">
    <Input
      type="email"
      placeholder="Enter your email"
      value={email}
      onChange={(e) => setEmail(e.target.value)}
      className="flex-1"
    />
    <Button type="submit" disabled={isSubmitting}>
      {isSubmitting ? "Joining..." : "Join Waitlist →"}
    </Button>
  </form>
  ```

### Footer Section

#### T024: Redesign Footer
- **Current file:** `Hero.tsx:907-911` (uses Footer component)
- **Component file:** `<repo>/frontend/src/components/Footer.tsx`
- **shadcn components needed:** separator
- **Estimated complexity:** Medium
- **Key changes:**
  - Add top border separator
  - Create 4-column layout: Brand | Product | Community | Legal
  - **Brand column:** Logo + tagline
  - **Product column:** Links to Features, Pricing, Dashboard
  - **Community column:** Social links (Twitter, Discord, Email)
  - **Legal column:** Terms, Privacy
  - Add sub-footer with copyright and social icons
  - Update all link hover states
  - Ensure pure black background with subtle top border
- **Layout structure:**
  ```tsx
  <footer className="bg-black border-t border-gray-800 py-12">
    <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-4 gap-8">
      <div>{/* Brand */}</div>
      <div>{/* Product */}</div>
      <div>{/* Community */}</div>
      <div>{/* Legal */}</div>
    </div>
    <Separator className="my-8" />
    <div className="max-w-7xl mx-auto px-6 flex justify-between">
      <span>© 2025 Settro</span>
      <div>{/* Social icons */}</div>
    </div>
  </footer>
  ```

---

## Phase 3: Dashboard & Navigation Redesign

**Time Estimate:** 12-15 hours
**Priority:** HIGH
**Files:** Dashboard.tsx, Overview.tsx, Conversations.tsx, Leads.tsx, Analytics.tsx

### Foundation

#### T030: Install Dashboard Components
- **shadcn components needed:** sidebar, tabs, progress, skeleton, chart, sonner, table, avatar
- **Estimated complexity:** Low
- **Installation command:**
  ```bash
  npx shadcn@latest add sidebar tabs progress skeleton chart table avatar --cwd <repo>/frontend --yes
  ```
- **Post-install:** Move from `frontend/@/` to `frontend/src/components/ui/`

### Dashboard Shell

#### T031: Redesign Dashboard Layout with Sidebar
- **Current file:** `<repo>/frontend/src/components/Dashboard.tsx:68-171`
- **shadcn components needed:** sidebar, avatar, button
- **Estimated complexity:** High
- **Dependencies:** T030
- **Key changes:**
  - Replace current vertical tab sidebar with shadcn Sidebar component
  - Update sidebar styling to pure black background
  - Add proper sidebar header with logo
  - Update tab items with icons and labels
  - Add user profile section in sidebar footer
  - Implement collapsible sidebar for mobile
  - Update active tab indication (remove gradient, use simpler highlight)
  - Preserve existing tab state management
- **Sidebar structure:**
  ```tsx
  <Sidebar>
    <SidebarHeader>
      <Logo />
    </SidebarHeader>
    <SidebarContent>
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>
            {tabs.map((tab) => (
              <SidebarMenuItem key={tab.id}>
                <SidebarMenuButton onClick={() => setActiveTab(tab.id)}>
                  {tab.icon}
                  <span>{tab.name}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>
    <SidebarFooter>
      {/* User profile + sign out */}
    </SidebarFooter>
  </Sidebar>
  ```

#### T032: Add OnboardingWidget to Dashboard
- **Current file:** `Dashboard.tsx:4` (already imported)
- **Estimated complexity:** Low
- **Key changes:**
  - Ensure OnboardingWidget displays prominently when incomplete
  - Position at top of dashboard content area
  - Update styling to match new aesthetic (handled in T070-T073)

### Overview Tab

#### T033: Redesign Statistics Cards
- **Current file:** `<repo>/frontend/src/components/dashboard/Overview.tsx:41-135`
- **shadcn components needed:** card
- **Estimated complexity:** Medium
- **Key changes:**
  - Replace custom stat cards with shadcn Card components
  - 3-column responsive grid (2 columns on tablet, 1 on mobile)
  - Update card styling: black background, subtle border
  - Add icons for each metric (using existing SVG icons or lucide-react)
  - Improve typography hierarchy (large numbers, smaller labels)
  - Add subtle hover effects
  - **TODO:** Connect to real backend data (noted in current code)
- **Card structure:**
  ```tsx
  <Card className="bg-black border-gray-800 hover:border-gray-700 transition-colors">
    <CardHeader className="flex flex-row items-center justify-between pb-2">
      <CardTitle className="text-sm font-medium text-muted-foreground">
        Total Conversations
      </CardTitle>
      <MessageSquare className="h-4 w-4 text-muted-foreground" />
    </CardHeader>
    <CardContent>
      <div className="text-4xl font-bold">127</div>
      <p className="text-xs text-muted-foreground mt-1">+12% from last month</p>
    </CardContent>
  </Card>
  ```

#### T034: Redesign Activity Feed
- **Current file:** `Overview.tsx:137-190`
- **shadcn components needed:** card, badge, separator
- **Estimated complexity:** Medium
- **Key changes:**
  - Wrap activity feed in shadcn Card
  - Update individual activity items with better spacing
  - Use shadcn Badge for activity types
  - Add avatars for user activities (use shadcn Avatar)
  - Improve timestamp formatting
  - Add Separator between items
  - Update colors to match new theme

#### T035: Redesign Quick Actions
- **Current file:** `Overview.tsx:192-232`
- **shadcn components needed:** card, button
- **Estimated complexity:** Low
- **Key changes:**
  - Replace custom action cards with shadcn Card components
  - Use shadcn Button for action triggers
  - Update grid layout (3 columns)
  - Add icons to action cards
  - Improve hover states

#### T036: Add Loading Skeletons to Overview
- **Current file:** Need to add loading states
- **shadcn components needed:** skeleton
- **Estimated complexity:** Low
- **Dependencies:** T030
- **Key changes:**
  - Create skeleton UI for statistics cards while loading
  - Add skeleton for activity feed
  - Add skeleton for quick actions
  - Implement loading state management
- **Example:**
  ```tsx
  {loading ? (
    <div className="grid grid-cols-3 gap-6">
      {[...Array(6)].map((_, i) => (
        <Card key={i}>
          <CardHeader>
            <Skeleton className="h-4 w-32" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-10 w-24" />
          </CardContent>
        </Card>
      ))}
    </div>
  ) : (
    // Actual content
  )}
  ```

### Conversations Tab (Placeholder)

#### T037: Design Conversations Empty State
- **Current file:** `<repo>/frontend/src/components/dashboard/Conversations.tsx:15-36`
- **shadcn components needed:** card, button
- **Estimated complexity:** Low
- **Key changes:**
  - Replace "Coming Soon" text with professional empty state
  - Use shadcn Card for empty state container
  - Add illustration or icon
  - Add descriptive text about conversations feature
  - Add CTA button (disabled or linking to docs)
  - Center content vertically and horizontally

#### T038: Plan Conversations UI Structure (Future)
- **Current file:** `Conversations.tsx`
- **shadcn components needed:** table, dialog, badge, avatar, input (search)
- **Estimated complexity:** N/A (planning only)
- **Key changes:**
  - Document structure for future implementation:
    - Left panel: Conversation list (table or list)
    - Right panel: Selected conversation detail
    - Search and filter bar at top
    - Badge for conversation states (active, paused, qualified, etc.)
    - Avatar for Instagram users
    - Dialog for manual message sending

### Leads Tab (Placeholder)

#### T039: Design Leads Empty State
- **Current file:** `<repo>/frontend/src/components/dashboard/Leads.tsx:15-36`
- **shadcn components needed:** card, button
- **Estimated complexity:** Low
- **Key changes:**
  - Replace "Coming Soon" with professional empty state
  - Similar structure to T037
  - Lead-specific messaging and icons

#### T040: Plan Leads UI Structure (Future)
- **Current file:** `Leads.tsx`
- **shadcn components needed:** table, badge, avatar, tabs (for filtering)
- **Estimated complexity:** N/A (planning only)
- **Key changes:**
  - Document structure for future implementation:
    - Table with lead information
    - Badge for lead status (new, contacted, qualified, booked, etc.)
    - Filter tabs (All, New, Qualified, Booked)
    - Sort options
    - Lead scoring visualization

### Analytics Tab (Placeholder)

#### T041: Design Analytics Empty State
- **Current file:** `<repo>/frontend/src/components/dashboard/Analytics.tsx:15-36`
- **shadcn components needed:** card, button
- **Estimated complexity:** Low
- **Key changes:**
  - Replace "Coming Soon" with professional empty state
  - Analytics-specific messaging and icons

#### T042: Plan Analytics UI Structure (Future)
- **Current file:** `Analytics.tsx`
- **shadcn components needed:** chart, card, tabs, select (date range)
- **Estimated complexity:** N/A (planning only)
- **Key changes:**
  - Document structure for future implementation:
    - Key metrics cards at top (similar to Overview)
    - Chart types: Line (conversations over time), Bar (messages by day), Pie (conversation states)
    - Date range selector
    - Export functionality button
    - Use recharts via shadcn Chart component

---

## Phase 4: Settings & Forms Redesign

**Time Estimate:** 10-12 hours
**Priority:** HIGH
**File:** `<repo>/frontend/src/components/Settings.tsx`

### Foundation

#### T050: Install Form Components
- **shadcn components needed:** form, input, textarea, label, select, sonner
- **Estimated complexity:** Low
- **Installation command:**
  ```bash
  npx shadcn@latest add form input textarea label select --cwd <repo>/frontend --yes
  ```
- **Post-install:** Move from `frontend/@/` to `frontend/src/components/ui/`
- **Note:** sonner should already be installed from T010

### Settings Layout

#### T051: Redesign Settings Page Layout
- **Current file:** `Settings.tsx:750` (main container)
- **shadcn components needed:** card, separator
- **Estimated complexity:** Medium
- **Key changes:**
  - Update main container to pure black background
  - Add page header with title and description
  - Organize sections with better visual separation
  - Use shadcn Separator between major sections
  - Add max-width container for better readability
  - Improve responsive layout for mobile

#### T052: Replace Alerts with Sonner Toasts
- **Current file:** Throughout Settings.tsx (multiple alert() calls)
- **shadcn components needed:** sonner
- **Estimated complexity:** Low
- **Dependencies:** T050
- **Key changes:**
  - Replace all `alert()` calls with Sonner toast notifications
  - Add Toaster component to Settings page
  - Use appropriate toast variants (success, error, info)
  - Examples:
    - Line 90: OAuth success → `toast.success()`
    - Line 244: Disconnect → `toast.info()`
    - Line 348: Refresh token → `toast.info()`
  - Import and configure:
    ```tsx
    import { toast } from 'sonner'
    import { Toaster } from '@/components/ui/sonner'

    // In component
    toast.success('Instagram account connected!', {
      description: `Connected as @${username}`
    })
    ```

### Section 1: Instagram Business Account

#### T053: Redesign Instagram Connection Section
- **Current file:** `Settings.tsx:226-360`
- **shadcn components needed:** card, button, badge
- **Estimated complexity:** Medium
- **Key changes:**
  - Wrap section in shadcn Card
  - Use CardHeader with title and description
  - Update connection status to use shadcn Badge (green for connected, gray for disconnected)
  - Replace custom button with shadcn Button component
  - Add better visual indication of connection state
  - Show token expiration with better formatting
  - Update "Disconnect" and "Refresh Token" placeholder buttons
- **Structure:**
  ```tsx
  <Card>
    <CardHeader>
      <CardTitle>Instagram Business Account</CardTitle>
      <CardDescription>
        Connect your Instagram Business Account to enable automated DM responses.
      </CardDescription>
    </CardHeader>
    <CardContent>
      {client?.instagram_username ? (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Badge variant="success">Connected</Badge>
            <span>@{client.instagram_username}</span>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm">Refresh Token</Button>
            <Button variant="destructive" size="sm">Disconnect</Button>
          </div>
        </div>
      ) : (
        <Button onClick={handleConnect}>Connect Instagram</Button>
      )}
    </CardContent>
  </Card>
  ```

### Section 2: Subscription & Usage

#### T054: Redesign Subscription Section
- **Current file:** `Settings.tsx:365-441`
- **shadcn components needed:** card, button, badge, progress
- **Estimated complexity:** Medium
- **Dependencies:** T030 (for progress component)
- **Key changes:**
  - Wrap section in shadcn Card
  - Use Badge to show plan name and status
  - Replace custom progress bar with shadcn Progress component
  - Update usage statistics display with better typography
  - Use shadcn Button for "Manage Subscription" and "Upgrade Plan"
  - Add visual indicator when approaching message limit
  - Show cancellation status if `cancel_at_period_end` is true
- **Structure:**
  ```tsx
  <Card>
    <CardHeader>
      <CardTitle>Subscription & Usage</CardTitle>
      <CardDescription>
        Manage your subscription and track message usage.
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <Badge variant="default">{subscription.plan_name}</Badge>
          <Badge variant="outline" className="ml-2">{subscription.status}</Badge>
        </div>
        <Button variant="outline" size="sm" onClick={handleManageSubscription}>
          Manage Subscription
        </Button>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span>Message Usage</span>
          <span>{subscription.messages_used} / {subscription.message_limit}</span>
        </div>
        <Progress
          value={(subscription.messages_used / subscription.message_limit) * 100}
          className="h-2"
        />
      </div>

      <Button variant="default" className="w-full">Upgrade Plan</Button>
    </CardContent>
  </Card>
  ```

### Section 3: Offer Settings

#### T055: Redesign Offer Settings Form
- **Current file:** `Settings.tsx:446-565`
- **shadcn components needed:** card, form, input, textarea, select, label
- **Estimated complexity:** High
- **Dependencies:** T050
- **Key changes:**
  - Wrap section in shadcn Card
  - Convert all form fields to use shadcn Form + Input/Textarea/Select
  - Add proper form validation with React Hook Form
  - Use shadcn Label for all form labels
  - Add field-level error messages
  - Update select dropdown for offering type
  - Improve form layout and spacing
  - Add loading state to save button
  - Replace save success message with Sonner toast
- **Form structure:**
  ```tsx
  <Card>
    <CardHeader>
      <CardTitle>Offer Settings</CardTitle>
      <CardDescription>
        Configure your offering details for AI conversations.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <FormField
            control={form.control}
            name="offerName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Offer Name *</FormLabel>
                <FormControl>
                  <Input placeholder="e.g., 30-Day Coaching Program" {...field} />
                </FormControl>
                <FormDescription>
                  The name of your product or service
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          {/* More fields */}
          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save Changes"}
          </Button>
        </form>
      </Form>
    </CardContent>
  </Card>
  ```

### Section 4: Key Benefits

#### T056: Redesign Key Benefits List
- **Current file:** `Settings.tsx:570-631`
- **shadcn components needed:** card, input, button, badge
- **Estimated complexity:** Medium
- **Key changes:**
  - Wrap section in shadcn Card
  - Use shadcn Input for new benefit entry
  - Update benefit list items with better styling
  - Add shadcn Badge for each benefit (with remove X button)
  - Use shadcn Button for "Add Benefit"
  - Improve visual feedback when adding/removing benefits
  - Add empty state when no benefits exist
- **Structure:**
  ```tsx
  <Card>
    <CardHeader>
      <CardTitle>Key Benefits</CardTitle>
      <CardDescription>
        List the main benefits of your offering.
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      <div className="flex gap-2">
        <Input
          placeholder="e.g., One-on-one coaching sessions"
          value={newBenefit}
          onChange={(e) => setNewBenefit(e.target.value)}
        />
        <Button onClick={handleAddBenefit}>Add</Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {keyBenefits.map((benefit, index) => (
          <Badge key={index} variant="secondary">
            {benefit}
            <button onClick={() => handleRemoveBenefit(index)} className="ml-2">
              ×
            </button>
          </Badge>
        ))}
      </div>
    </CardContent>
  </Card>
  ```

### Section 5: Testimonials

#### T057: Redesign Testimonials List
- **Current file:** `Settings.tsx:636-697`
- **shadcn components needed:** card, textarea, button
- **Estimated complexity:** Medium
- **Key changes:**
  - Similar to T056 but for testimonials
  - Use Textarea instead of Input for longer testimonials
  - Add character count for testimonials
  - Better visual separation between testimonials
  - Add edit functionality (optional enhancement)

### Section 6: Calendly Integration

#### T058: Redesign Calendly Section
- **Current file:** `Settings.tsx:702-723`
- **shadcn components needed:** card, input, label
- **Estimated complexity:** Low
- **Key changes:**
  - Wrap section in shadcn Card
  - Use shadcn Input with URL validation
  - Add visual indicator when URL is valid/invalid
  - Show example Calendly link format
  - Add help text with link to Calendly

### Section 7: Timezone Configuration

#### T059: Redesign Timezone Selector
- **Current file:** `Settings.tsx:728-745`
- **shadcn components needed:** card, select, label
- **Estimated complexity:** Low
- **Key changes:**
  - Wrap section in shadcn Card
  - Replace native select with shadcn Select component
  - Improve dropdown styling
  - Add search functionality to Select (if many timezones)
  - Show current time in selected timezone

---

## Phase 5: Authentication & Onboarding

**Time Estimate:** 6-8 hours
**Priority:** MEDIUM
**Files:** Login.tsx, Signup.tsx, OnboardingWidget.tsx

### Authentication Pages

#### T060: Install Additional Components
- **shadcn components needed:** alert (for error messages)
- **Estimated complexity:** Low
- **Installation command:**
  ```bash
  npx shadcn@latest add alert --cwd <repo>/frontend --yes
  ```

#### T061: Redesign Login Page
- **Current file:** `<repo>/frontend/src/components/Login.tsx`
- **shadcn components needed:** card, form, input, label, button, alert
- **Estimated complexity:** Medium
- **Dependencies:** T050, T060
- **Key changes:**
  - Center card on pure black background
  - Use shadcn Card for form container
  - Convert form to use shadcn Form components
  - Replace custom inputs with shadcn Input
  - Add proper form validation
  - Use shadcn Alert for error messages (instead of red div)
  - Update "Sign Up" link styling
  - Add subtle animations on mount
  - Improve responsive design
- **Layout:**
  ```tsx
  <div className="min-h-screen bg-black flex items-center justify-center px-6">
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-2xl">Welcome back</CardTitle>
        <CardDescription>Sign in to your account</CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            {/* Form fields */}
          </form>
        </Form>
      </CardContent>
      <CardFooter>
        <p className="text-sm text-muted-foreground">
          Don't have an account? <Link to="/signup">Sign up</Link>
        </p>
      </CardFooter>
    </Card>
  </div>
  ```

#### T062: Redesign Signup Page
- **Current file:** `<repo>/frontend/src/components/Signup.tsx`
- **shadcn components needed:** card, form, input, label, button, alert
- **Estimated complexity:** Medium
- **Dependencies:** T050, T060
- **Key changes:**
  - Same approach as T061 for Login page
  - Ensure password confirmation field included
  - Add password strength indicator (optional enhancement)
  - Update "Log In" link styling
  - Match Login page aesthetic

### Onboarding Widget

#### T070: Redesign OnboardingWidget Container
- **Current file:** `<repo>/frontend/src/components/OnboardingWidget.tsx:82-255`
- **shadcn components needed:** card, button, badge
- **Estimated complexity:** Medium
- **Key changes:**
  - Replace custom card styling with shadcn Card
  - Update minimize/expand buttons with shadcn Button (icon variant)
  - Improve widget positioning and responsiveness
  - Add subtle shadow for elevation
  - Update color scheme to match pure black theme

#### T071: Redesign Progress Bar
- **Current file:** `OnboardingWidget.tsx:137-162`
- **shadcn components needed:** progress
- **Estimated complexity:** Low
- **Dependencies:** T030
- **Key changes:**
  - Replace custom progress bar with shadcn Progress component
  - Update progress percentage calculation
  - Improve visual feedback for completion state
  - Add smooth animation on progress changes

#### T072: Redesign Step Checklist
- **Current file:** `OnboardingWidget.tsx:164-246`
- **shadcn components needed:** badge, button
- **Estimated complexity:** Medium
- **Key changes:**
  - Update step items with better typography
  - Use green checkmarks (like Magic UI pricing cards) for completed steps
  - Use shadcn Badge for step status indicators
  - Improve CTA button styling (use shadcn Button)
  - Add hover states to step items
  - Better spacing between steps
- **Step structure:**
  ```tsx
  <div className="space-y-4">
    {steps.map((step) => (
      <div key={step.id} className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {step.completed ? (
            <Check className="w-5 h-5 text-green-500" />
          ) : (
            <Circle className="w-5 h-5 text-muted-foreground" />
          )}
          <span className={step.completed ? "line-through text-muted-foreground" : ""}>
            {step.label}
          </span>
        </div>
        {!step.completed && (
          <Button variant="outline" size="sm" asChild>
            <Link to={step.link}>Complete</Link>
          </Button>
        )}
      </div>
    ))}
  </div>
  ```

#### T073: Add Completion Celebration
- **Current file:** Need to add when all steps complete
- **shadcn components needed:** badge, button
- **Estimated complexity:** Low
- **Key changes:**
  - Add celebration UI when onboarding is 100% complete
  - Use confetti animation or similar (optional)
  - Show congratulatory message
  - Add "Get Started" CTA to main dashboard features
  - Auto-minimize after celebration (with option to expand)

---

## Phase 6: Polish, Animations & Testing

**Time Estimate:** 8-10 hours
**Priority:** MEDIUM
**Status:** Final refinement phase

### Animation & Interactions

#### T080: Add Framer Motion Animations
- **Current files:** All redesigned components
- **Estimated complexity:** Medium
- **Key changes:**
  - Add fade-in animations on page/component mount
  - Add smooth transitions for tab changes
  - Add hover animations for interactive elements (cards, buttons)
  - Add scroll-based animations for landing page sections
  - Ensure animations respect `prefers-reduced-motion`
- **Examples:**
  ```tsx
  // Page mount animation
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.5 }}
  >
    {/* Content */}
  </motion.div>

  // Card hover animation
  <motion.div whileHover={{ scale: 1.02 }} transition={{ duration: 0.2 }}>
    <Card>...</Card>
  </motion.div>
  ```

#### T081: Add Loading States Throughout
- **Current files:** All components with async operations
- **shadcn components needed:** skeleton, spinner (if available)
- **Estimated complexity:** Medium
- **Key changes:**
  - Add skeleton loaders for all data-fetching components
  - Add button loading states (spinner + "Loading..." text)
  - Add page-level loading states
  - Add smooth transitions between loading and loaded states
  - Ensure loading states match new aesthetic

#### T082: Implement Consistent Hover States
- **Current files:** All interactive elements
- **Estimated complexity:** Low
- **Key changes:**
  - Ensure all buttons have proper hover states
  - Add hover effects to cards (border color change, subtle scale)
  - Add hover effects to links (color change)
  - Ensure hover states are consistent across the app
  - Test hover states on all interactive elements

#### T083: Add Focus States for Accessibility
- **Current files:** All interactive elements
- **Estimated complexity:** Low
- **Key changes:**
  - Ensure all focusable elements have visible focus indicators
  - Use shadcn's default focus ring styling (purple ring)
  - Test keyboard navigation throughout the app
  - Ensure focus order is logical
  - Add skip-to-content links where appropriate

### Responsive Design

#### T084: Test and Fix Mobile Responsiveness
- **Current files:** All redesigned components
- **Estimated complexity:** High
- **Key changes:**
  - Test all pages on mobile viewports (320px, 375px, 414px)
  - Fix navigation for mobile (hamburger menu if needed)
  - Ensure pricing cards stack properly on mobile
  - Test dashboard sidebar behavior on mobile (collapsible)
  - Fix form layouts for mobile
  - Ensure touch targets are minimum 44px × 44px
  - Test on actual devices (iOS, Android)

#### T085: Test and Fix Tablet Responsiveness
- **Current files:** All redesigned components
- **Estimated complexity:** Medium
- **Key changes:**
  - Test all pages on tablet viewports (768px, 1024px)
  - Adjust grid layouts for tablet (2-column where appropriate)
  - Test sidebar behavior on tablet
  - Ensure readable typography on tablet

#### T086: Optimize Desktop Experience
- **Current files:** All redesigned components
- **Estimated complexity:** Low
- **Key changes:**
  - Test on large desktop screens (1920px+)
  - Ensure max-width containers prevent excessive line lengths
  - Test on ultra-wide monitors
  - Ensure dashboard layout is optimal on large screens

### Performance

#### T087: Optimize Images and Assets
- **Current files:** All components with images
- **Estimated complexity:** Low
- **Key changes:**
  - Compress all images (use WebP format where possible)
  - Add lazy loading for images below the fold
  - Optimize SVG icons (remove unnecessary attributes)
  - Add proper alt text to all images
  - Ensure logo and branding assets are optimized

#### T088: Code Splitting and Lazy Loading
- **Current files:** App.tsx, route configuration
- **Estimated complexity:** Medium
- **Key changes:**
  - Implement React.lazy() for route components
  - Add Suspense boundaries with loading states
  - Split large components into smaller chunks
  - Lazy load heavy dependencies (Chart library, etc.)
- **Example:**
  ```tsx
  const Dashboard = lazy(() => import('./components/Dashboard'))
  const Settings = lazy(() => import('./components/Settings'))

  // In routes
  <Route
    path="/dashboard"
    element={
      <Suspense fallback={<LoadingSpinner />}>
        <Dashboard />
      </Suspense>
    }
  />
  ```

#### T089: Optimize Bundle Size
- **Current files:** Build configuration
- **Estimated complexity:** Low
- **Key changes:**
  - Analyze bundle with `npm run build -- --analyze`
  - Remove unused dependencies
  - Ensure tree-shaking is working correctly
  - Consider splitting vendor chunks
  - Target bundle size < 500 KB (gzipped)

### Testing & QA

#### T090: Cross-Browser Testing
- **Browsers:** Chrome, Firefox, Safari, Edge
- **Estimated complexity:** Medium
- **Key changes:**
  - Test all functionality in each browser
  - Fix any browser-specific CSS issues
  - Test on Safari (especially for iOS users)
  - Ensure Framer Motion animations work in all browsers
  - Test form submissions and validations

#### T091: Accessibility Audit
- **Tools:** Lighthouse, axe DevTools
- **Estimated complexity:** Medium
- **Key changes:**
  - Run Lighthouse accessibility audit (target score: 95+)
  - Fix all WCAG 2.1 AA violations
  - Ensure proper heading hierarchy
  - Add ARIA labels where needed
  - Test with screen reader (VoiceOver, NVDA)
  - Ensure color contrast ratios meet standards (4.5:1 for text)

#### T092: Performance Audit
- **Tools:** Lighthouse, WebPageTest
- **Estimated complexity:** Low
- **Key changes:**
  - Run Lighthouse performance audit (target score: 90+)
  - Optimize Largest Contentful Paint (LCP < 2.5s)
  - Optimize First Input Delay (FID < 100ms)
  - Optimize Cumulative Layout Shift (CLS < 0.1)
  - Add performance monitoring (optional)

#### T093: User Testing
- **Estimated complexity:** Medium
- **Key changes:**
  - Test with real users (internal team + beta users)
  - Gather feedback on new UI
  - Identify usability issues
  - Fix critical issues before launch
  - Document feedback for future iterations

### Documentation

#### T094: Update Component Documentation
- **Current files:** Create/update component docs
- **Estimated complexity:** Low
- **Key changes:**
  - Document all shadcn components used
  - Create style guide for consistent development
  - Document color palette and typography scale
  - Document component patterns and best practices
  - Add code examples for common patterns

#### T095: Create Migration Guide
- **Current files:** Create new documentation
- **Estimated complexity:** Low
- **Key changes:**
  - Document what changed in the redesign
  - Create before/after comparison screenshots
  - Document any breaking changes
  - Add troubleshooting guide
  - Document new components and their usage

---

## Dependencies Graph

### Critical Path (Must be done in order):

```
T001-T003 (Foundation) ✅
    ↓
T010 (Install landing components)
    ↓
T011-T024 (Landing page redesign)
    ↓
T030 (Install dashboard components)
    ↓
T031-T042 (Dashboard redesign)
    ↓
T050 (Install form components)
    ↓
T051-T059 (Settings redesign)
    ↓
T060-T073 (Auth & Onboarding)
    ↓
T080-T095 (Polish & Testing)
```

### Can be done in parallel:

**After T010:**
- T011-T016 (Hero section)
- T017-T018 (Features/Process)
- T019-T021 (Pricing section)
- T022-T024 (Social proof/Waitlist/Footer)

**After T030:**
- T031-T032 (Dashboard shell)
- T033-T036 (Overview tab)
- T037-T042 (Other tabs)

**After T050:**
- T051-T052 (Settings layout)
- T053-T059 (All settings sections can be done in parallel)

**After T060:**
- T061 (Login)
- T062 (Signup)
- T070-T073 (Onboarding widget)

---

## Implementation Timeline

### Phase 1: Foundation ✅
- **Status:** Complete
- **Time:** Already done

### Phase 2: Landing Page (T010-T024)
- **Estimated Time:** 8-10 hours
- **Week 1:**
  - Day 1-2: T010-T016 (Foundation + Hero)
  - Day 3: T017-T018 (Features + Process)
  - Day 4: T019-T021 (Pricing)
  - Day 5: T022-T024 (Final sections)

### Phase 3: Dashboard (T030-T042)
- **Estimated Time:** 12-15 hours
- **Week 2:**
  - Day 1: T030-T031 (Install + Sidebar)
  - Day 2-3: T033-T036 (Overview tab)
  - Day 4: T037-T042 (Other tabs)

### Phase 4: Settings (T050-T059)
- **Estimated Time:** 10-12 hours
- **Week 3:**
  - Day 1: T050-T052 (Install + Layout)
  - Day 2: T053-T054 (Instagram + Subscription)
  - Day 3: T055-T057 (Offer settings + Benefits + Testimonials)
  - Day 4: T058-T059 (Calendly + Timezone)

### Phase 5: Auth & Onboarding (T060-T073)
- **Estimated Time:** 6-8 hours
- **Week 4:**
  - Day 1: T060-T062 (Auth pages)
  - Day 2: T070-T073 (Onboarding widget)

### Phase 6: Polish & Testing (T080-T095)
- **Estimated Time:** 8-10 hours
- **Week 4-5:**
  - Day 3: T080-T083 (Animations + States)
  - Day 4: T084-T086 (Responsive)
  - Day 5: T087-T089 (Performance)
  - Day 6: T090-T093 (Testing)
  - Day 7: T094-T095 (Documentation)

### Total Timeline
- **Total Estimated Time:** 60-75 hours
- **Calendar Time:** 5-6 weeks (assuming 10-15 hours/week)
- **Recommended:** 2-3 developers working in parallel = 2-3 weeks

---

## Risk Assessment

### High Risk Items

#### R01: shadcn Component Installation Bug
- **Issue:** CLI installs components to literal `@/` path instead of resolving alias
- **Impact:** HIGH - Affects all component installations
- **Mitigation:**
  - Always run post-install move command
  - Document workaround clearly
  - Consider creating installation script
- **Workaround:**
  ```bash
  npx shadcn@latest add [component] --cwd /path/to/frontend --yes
  mv frontend/@/components/ui/* frontend/src/components/ui/
  rm -rf frontend/@
  ```

#### R02: Tailwind v4 Compatibility
- **Issue:** Tailwind v4 has different syntax than v3 (no `@apply`)
- **Impact:** MEDIUM - Some shadcn examples may not work
- **Mitigation:**
  - Test all installed components
  - Convert @apply directives to CSS properties
  - Document Tailwind v4 patterns
- **Example fix:**
  ```css
  /* Instead of: @apply bg-background text-foreground; */
  background-color: hsl(var(--background));
  color: hsl(var(--foreground));
  ```

#### R03: Breaking Existing Functionality
- **Issue:** Redesign might accidentally break existing features
- **Impact:** HIGH - Could break auth, billing, or Instagram integration
- **Mitigation:**
  - Test all functionality after each major change
  - Preserve existing API calls and data flow
  - Don't modify backend integration logic
  - Create backup branch before major changes
- **Critical flows to preserve:**
  - Authentication (login, signup, signout)
  - Billing checkout flow
  - Instagram OAuth connection
  - Settings save functionality
  - Onboarding progress tracking

### Medium Risk Items

#### R04: Performance Regression
- **Issue:** Adding animations and heavy components could slow down app
- **Impact:** MEDIUM - Could affect user experience
- **Mitigation:**
  - Implement code splitting (T088)
  - Use lazy loading for heavy components
  - Monitor bundle size throughout development
  - Run Lighthouse audits regularly

#### R05: Mobile Responsiveness Issues
- **Issue:** Design looks great on desktop but breaks on mobile
- **Impact:** MEDIUM - Many users access on mobile
- **Mitigation:**
  - Test mobile-first during development
  - Use responsive design patterns from start
  - Test on actual devices early
  - Allocate dedicated time for mobile fixes (T084)

#### R06: Browser Compatibility
- **Issue:** Modern CSS/JS features might not work in older browsers
- **Impact:** MEDIUM - Some users on older browsers
- **Mitigation:**
  - Test in all major browsers (T090)
  - Use progressive enhancement
  - Provide fallbacks for critical features
  - Document browser support requirements

### Low Risk Items

#### R07: Timeline Overrun
- **Issue:** Tasks taking longer than estimated
- **Impact:** LOW - Project is internal with flexible timeline
- **Mitigation:**
  - Build in 20% buffer time
  - Prioritize high-impact tasks first
  - Can ship incrementally (phase by phase)
  - Regular progress reviews

#### R08: Design Inconsistencies
- **Issue:** Components don't match overall aesthetic
- **Impact:** LOW - Visual polish issue
- **Mitigation:**
  - Create style guide early (T094)
  - Regular design reviews
  - Use shadcn components consistently
  - Document design patterns

#### R09: Accessibility Issues
- **Issue:** New design might have accessibility problems
- **Impact:** LOW - Can be fixed post-launch
- **Mitigation:**
  - Use shadcn components (built with accessibility)
  - Run accessibility audits (T091)
  - Test with keyboard navigation
  - Test with screen readers

---

## Success Criteria

### Functional Requirements
- ✅ All existing features work identically
- ✅ No regressions in authentication flow
- ✅ Billing checkout still functional
- ✅ Instagram connection still works
- ✅ Settings save correctly
- ✅ Onboarding progress tracking accurate

### Design Requirements
- ✅ Pure black background (#000000) throughout
- ✅ Large typography scale (96px hero headings)
- ✅ Generous spacing (2-3x current)
- ✅ All shadcn components properly integrated
- ✅ Consistent styling across all pages
- ✅ Professional, enterprise-grade appearance

### Performance Requirements
- ✅ Lighthouse Performance score: 90+
- ✅ Lighthouse Accessibility score: 95+
- ✅ Bundle size: < 500 KB (gzipped)
- ✅ LCP: < 2.5s
- ✅ FID: < 100ms
- ✅ CLS: < 0.1

### Responsive Requirements
- ✅ Works on mobile (320px - 414px)
- ✅ Works on tablet (768px - 1024px)
- ✅ Works on desktop (1280px - 1920px+)
- ✅ Touch-friendly on mobile (44px+ touch targets)
- ✅ Readable typography on all devices

### Browser Requirements
- ✅ Chrome (latest 2 versions)
- ✅ Firefox (latest 2 versions)
- ✅ Safari (latest 2 versions)
- ✅ Edge (latest 2 versions)

---

## Installation Quick Reference

### Component Installation Pattern
```bash
# Always use this pattern for ALL component installations
npx shadcn@latest add [component-name] --cwd <repo>/frontend --yes

# Then immediately move components
mv <repo>/frontend/@/components/ui/* <repo>/frontend/src/components/ui/
rm -rf <repo>/frontend/@
```

### All Components to Install (by phase)

**Phase 2 (Landing):**
```bash
npx shadcn@latest add input sonner alert --cwd <repo>/frontend --yes
```

**Phase 3 (Dashboard):**
```bash
npx shadcn@latest add sidebar tabs progress skeleton chart table avatar --cwd <repo>/frontend --yes
```

**Phase 4 (Settings):**
```bash
npx shadcn@latest add form input textarea label select --cwd <repo>/frontend --yes
```

**Phase 5 (Auth):**
```bash
# Most components already installed, just need:
npx shadcn@latest add alert --cwd <repo>/frontend --yes
```

---

## Component Usage Examples

### Button Variants
```tsx
import { Button } from '@/components/ui/button'

<Button variant="default">Primary Action</Button>
<Button variant="secondary">Secondary</Button>
<Button variant="outline">Outlined</Button>
<Button variant="ghost">Ghost</Button>
<Button variant="destructive">Delete</Button>
<Button variant="link">Link Style</Button>
```

### Card Layout
```tsx
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card'

<Card>
  <CardHeader>
    <CardTitle>Card Title</CardTitle>
    <CardDescription>Card description</CardDescription>
  </CardHeader>
  <CardContent>
    {/* Main content */}
  </CardContent>
  <CardFooter>
    {/* Footer actions */}
  </CardFooter>
</Card>
```

### Form Pattern
```tsx
import { Form, FormField, FormItem, FormLabel, FormControl, FormDescription, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { useForm } from 'react-hook-form'

const form = useForm()

<Form {...form}>
  <form onSubmit={form.handleSubmit(onSubmit)}>
    <FormField
      control={form.control}
      name="fieldName"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Label</FormLabel>
          <FormControl>
            <Input {...field} />
          </FormControl>
          <FormDescription>Helper text</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  </form>
</Form>
```

### Toast Notifications
```tsx
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'

// Add <Toaster /> to your app root or page component

// Then use anywhere:
toast.success('Success message')
toast.error('Error message')
toast.info('Info message')
toast('Default message')

// With description:
toast.success('Settings saved!', {
  description: 'Your changes have been saved successfully.'
})
```

---

## Notes for Implementation

### General Guidelines

1. **Always test after each task** - Don't accumulate untested changes
2. **Commit frequently** - Small, atomic commits with clear messages
3. **Test existing functionality** - Ensure no regressions
4. **Mobile-first approach** - Design for mobile, enhance for desktop
5. **Accessibility first** - Use semantic HTML, proper ARIA labels
6. **Performance conscious** - Monitor bundle size, use lazy loading

### Code Style

- **TypeScript:** Use strict typing, avoid `any`
- **Components:** Functional components with hooks
- **Styling:** Use Tailwind classes, avoid inline styles
- **Naming:** PascalCase for components, camelCase for functions
- **File structure:** One component per file
- **Imports:** Group imports (React, libraries, components, utils)

### Testing Checklist (Per Task)

- [ ] Component renders without errors
- [ ] Styling matches design reference
- [ ] Responsive on mobile, tablet, desktop
- [ ] Keyboard navigation works
- [ ] Focus states visible
- [ ] Loading states work
- [ ] Error states work
- [ ] Existing functionality preserved
- [ ] No console errors or warnings
- [ ] TypeScript compilation successful

---

## Appendix: File Locations

### Current Component Files

**Landing Page:**
- `<repo>/frontend/src/components/Hero.tsx`
- `<repo>/frontend/src/components/Footer.tsx`
- `<repo>/frontend/src/components/Logo.tsx`

**Dashboard:**
- `<repo>/frontend/src/components/Dashboard.tsx`
- `<repo>/frontend/src/components/dashboard/Overview.tsx`
- `<repo>/frontend/src/components/dashboard/Conversations.tsx`
- `<repo>/frontend/src/components/dashboard/Leads.tsx`
- `<repo>/frontend/src/components/dashboard/Analytics.tsx`

**Settings:**
- `<repo>/frontend/src/components/Settings.tsx`

**Authentication:**
- `<repo>/frontend/src/components/Login.tsx`
- `<repo>/frontend/src/components/Signup.tsx`

**Onboarding:**
- `<repo>/frontend/src/components/OnboardingWidget.tsx`

**UI Components (shadcn):**
- `<repo>/frontend/src/components/ui/`

### Configuration Files

- `<repo>/frontend/components.json` - shadcn config
- `<repo>/frontend/tailwind.config.ts` - Tailwind config
- `<repo>/frontend/vite.config.ts` - Vite config
- `<repo>/frontend/tsconfig.app.json` - TypeScript config
- `<repo>/frontend/src/index.css` - Global styles + CSS variables

### Documentation

- `<repo>/CURRENT_APP_STATE.md` - Current app documentation
- `<repo>/DESIGN_REFERENCE_ANALYSIS.md` - Design reference
- `<repo>/SHADCN_SETUP_COMPLETE.md` - Setup documentation
- `<repo>/design-docs/ui-redesign/TASK_LIST.md` - This document

---

## Appendix: shadcn Registry Access

### Configured Registries
- **@shadcn** - Official shadcn/ui registry (449 components)

### Search Components
```bash
# Search for components
npx shadcn@latest search [query]

# View component details
npx shadcn@latest view @shadcn/[component-name]

# List all components in registry
npx shadcn@latest view @shadcn
```

### Key Components Available

**UI Primitives:**
- button, card, badge, separator, switch ✅ (installed)
- input, textarea, label, select, checkbox, radio-group
- dialog, alert-dialog, sheet, drawer
- popover, tooltip, hover-card
- dropdown-menu, context-menu, navigation-menu

**Layout:**
- sidebar, tabs, accordion, collapsible
- scroll-area, resizable
- breadcrumb

**Feedback:**
- sonner (toast), alert, progress, skeleton, spinner

**Data Display:**
- table, pagination
- chart (recharts wrapper)
- avatar, calendar, carousel

**Pre-built Blocks:**
- dashboard-01 through dashboard-07
- sidebar-01 through sidebar-16
- login-01 through login-05
- And many more examples and blocks

---

**End of Task List**

This comprehensive task list provides a complete roadmap for transforming Settro's UI to match the Magic UI aesthetic while preserving all existing functionality. Each task is actionable, includes estimated complexity, lists dependencies, and provides implementation guidance.

**Total Tasks:** 95 (T001-T095)
**Estimated Total Time:** 60-75 hours
**Status:** Ready for implementation

**Next Step:** Begin with Phase 2 (Landing Page Redesign) starting with T010.
