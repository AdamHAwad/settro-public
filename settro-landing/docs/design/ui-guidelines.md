# Settro UI Guidelines

This document outlines the design system, styling requirements, and UI patterns for building new pages and components in the Settro application.

## Design Philosophy

Settro uses a **modern, dark SaaS aesthetic** with:
- Sophisticated dark backgrounds with atmospheric effects
- Purple and blue gradient accents
- Subtle animations and transitions
- Glass-morphism effects (backdrop blur)
- Clean, minimalist layouts with ample whitespace

---

## Core Background System

Every page should implement the following background system for visual consistency:

### Required Components

```tsx
import { StarryBackground } from '@/components/ui/starry-background';
import { GrainTexture } from '@/components/ui/grain-texture';
```

### Background Structure

```tsx
<div className="min-h-screen bg-black text-white relative overflow-hidden">
  {/* Animated starry background */}
  <StarryBackground />

  {/* Film grain texture overlay */}
  <GrainTexture />

  {/* Radial gradient effects */}
  <div className="fixed inset-0 pointer-events-none">
    <div className="absolute top-0 left-0 w-[600px] h-[600px] bg-purple-500/10 rounded-full blur-[128px]"></div>
    <div className="absolute bottom-0 right-0 w-[600px] h-[600px] bg-blue-500/10 rounded-full blur-[128px]"></div>
  </div>

  {/* Page content - always relative z-10 */}
  <div className="relative z-10">
    {/* Your content here */}
  </div>
</div>
```

**Important Notes:**
- Background uses `bg-black`, never gradients
- All content must have `relative z-10` to appear above background effects
- Radial gradients use low opacity (typically `/10`, `/8`, `/7`, `/5`)
- Use `pointer-events-none` on background elements
- For dashboard-style layouts, use `bg-transparent` on content containers

---

## Color Palette

### Primary Colors
- **Black**: `bg-black` - Main background
- **Purple Accent**: `from-purple-600`, `to-purple-600`, `bg-purple-500/10`
- **Blue Accent**: `from-blue-600`, `to-blue-600`, `bg-blue-500/10`
- **Gradient**: `bg-gradient-to-r from-blue-600 to-purple-600`

### Neutral Colors (Zinc Scale)
- **Zinc-800**: `bg-zinc-800` - Borders, dividers, progress bars
- **Zinc-900**: `bg-zinc-900/80` - Cards, containers with opacity
- **Gray-400**: `text-gray-400` - Secondary text
- **White**: `text-white` - Primary text

### Status Colors
- **Success/Green**: `text-green-400`, `bg-green-500/10`, `from-green-500 to-emerald-600`
- **Error/Red**: `text-red-400`, `bg-red-500/10`, `border-red-500/20`
- **Warning/Yellow**: Use sparingly

---

## Typography

### Font Family
```css
font-family: 'Inter', system-ui, -apple-system, sans-serif;
```
Loaded in `index.html`:
```html
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet" />
```

### Heading Sizes
- **Hero/H1**: `text-4xl md:text-5xl font-bold` or `text-5xl md:text-6xl font-bold`
- **H2**: `text-3xl font-bold` or `text-2xl font-semibold`
- **H3**: `text-xl font-semibold`
- **Body**: `text-base` or `text-lg`
- **Small**: `text-sm`
- **Extra Small**: `text-xs`

### Font Weights
- **Light**: `font-light` (300) - Rarely used
- **Regular**: `font-normal` (400) - Body text
- **Medium**: `font-medium` (500) - Emphasized text
- **Semibold**: `font-semibold` (600) - Subheadings
- **Bold**: `font-bold` (700) - Headings

### Text Colors
- **Primary**: `text-white`
- **Secondary**: `text-gray-400` or `text-muted-foreground`
- **Gradient Text**:
  ```tsx
  className="bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent"
  ```

---

## Component Patterns

### Cards

#### Standard Card
```tsx
<Card className="bg-zinc-900/80 backdrop-blur-sm border-zinc-800">
  <CardContent className="p-6">
    {/* Content */}
  </CardContent>
</Card>
```

#### Hover Card (for dashboard stats, etc.)
```tsx
<Card className="bg-zinc-900/80 backdrop-blur-sm border-zinc-800 hover:border-blue-500/50 transition-all duration-300 hover:shadow-lg hover:shadow-blue-500/10">
  <CardContent className="p-6">
    {/* Content */}
  </CardContent>
</Card>
```

#### Info/Alert Card
```tsx
<div className="bg-zinc-900/80 backdrop-blur-sm rounded-lg border border-zinc-800 p-6">
  {/* Content */}
</div>
```

### Buttons

#### Primary Button (CTA)
```tsx
<button className="px-8 py-4 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg font-semibold hover:shadow-2xl hover:shadow-blue-500/50 transition-all duration-300 transform hover:scale-105">
  Button Text
</button>
```

#### Secondary/Ghost Button
```tsx
<Button variant="ghost" className="text-zinc-400 hover:text-white hover:bg-zinc-900">
  Button Text
</Button>
```

#### Icon Button
```tsx
<button className="w-10 h-10 rounded-lg bg-zinc-900 hover:bg-zinc-800 transition-colors flex items-center justify-center">
  <svg className="w-5 h-5" />
</button>
```

### Input Fields

```tsx
<Input
  type="text"
  className="w-full px-4 py-3 bg-zinc-900 border border-zinc-800 rounded-lg text-white placeholder:text-gray-500 focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all"
  placeholder="Enter text..."
/>
```

### Select/Dropdown

```tsx
<select className="w-full px-4 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:ring-2 focus:ring-purple-500 focus:border-transparent">
  <option>Option 1</option>
  <option>Option 2</option>
</select>
```

---

## Layout Patterns

### Page Container
```tsx
<div className="max-w-7xl mx-auto p-8">
  {/* Page content */}
</div>
```

### Two-Column Layout
```tsx
<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
  {/* Columns */}
</div>
```

### Three-Column Stats Grid
```tsx
<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
  {/* Cards */}
</div>
```

### Centered Content
```tsx
<div className="min-h-screen flex items-center justify-center px-6">
  <div className="max-w-md w-full">
    {/* Centered content */}
  </div>
</div>
```

---

## Spacing Guidelines

- **Page Padding**: `p-8` or `px-6 py-8`
- **Section Spacing**: `space-y-8` or `space-y-6`
- **Component Gaps**: `gap-6`, `gap-4`, `gap-3`
- **Card Padding**: `p-6` or `p-4`
- **Button Padding**: `px-8 py-4` (large), `px-6 py-3` (medium), `px-4 py-2` (small)

---

## Icons

Use inline SVG icons with consistent sizing:

```tsx
{/* Small Icon */}
<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="..." />
</svg>

{/* Medium Icon */}
<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="..." />
</svg>

{/* Large Icon */}
<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="..." />
</svg>
```

---

## Animations & Transitions

### Standard Transitions
```tsx
className="transition-all duration-300"
```

### Hover Effects
```tsx
className="hover:scale-105 transition-transform"
className="hover:shadow-2xl hover:shadow-blue-500/50 transition-all"
```

### Loading Spinner
```tsx
<div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
```

### Framer Motion Slide (for wizards/multi-step forms)
```tsx
import { motion, AnimatePresence } from 'framer-motion';

<AnimatePresence mode="wait">
  <motion.div
    key={step}
    initial={{ opacity: 0, x: 100 }}
    animate={{ opacity: 1, x: 0 }}
    exit={{ opacity: 0, x: -100 }}
    transition={{ duration: 0.3 }}
  >
    {/* Content */}
  </motion.div>
</AnimatePresence>
```

---

## Dashboard-Specific Patterns

### Dashboard Container
The dashboard uses a sidebar layout where the main container should NOT have `bg-black`:

```tsx
<div className="min-h-screen w-full bg-transparent text-white flex relative z-10">
  {/* Sidebar */}
  <Sidebar className="border-r border-zinc-800">
    {/* Sidebar content */}
  </Sidebar>

  {/* Main content */}
  <SidebarInset className="flex-1">
    <div className="h-full overflow-y-auto bg-transparent">
      <div className="max-w-7xl mx-auto p-8">
        {/* Dashboard content */}
      </div>
    </div>
  </SidebarInset>
</div>
```

**Key Point**: Use `bg-transparent` on dashboard content containers so the parent StarryBackground shows through.

### Stat Cards (Dashboard)
```tsx
<Card className="bg-zinc-900/80 backdrop-blur-sm border-zinc-800 hover:border-purple-500/50 transition-all duration-300 hover:shadow-lg hover:shadow-purple-500/10">
  <CardContent className="p-6">
    <div className="flex items-center justify-between mb-4">
      <div className="w-12 h-12 bg-purple-500/10 rounded-lg flex items-center justify-center shadow-lg shadow-purple-500/20">
        <svg className="w-6 h-6 text-purple-400" />
      </div>
      <span className="text-green-400 text-sm font-semibold">+12%</span>
    </div>
    <h3 className="text-muted-foreground text-sm mb-2 font-medium">Metric Name</h3>
    <p className="text-4xl font-bold text-white">1,234</p>
  </CardContent>
</Card>
```

---

## Form Styling

### Form Container
```tsx
<div className="space-y-6">
  {/* Form fields */}
</div>
```

### Form Field with Label
```tsx
<div>
  <label className="block text-sm font-medium text-gray-300 mb-2">
    Label Text
  </label>
  <Input
    type="text"
    className="w-full px-4 py-3 bg-zinc-900 border border-zinc-800 rounded-lg text-white placeholder:text-gray-500 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
  />
</div>
```

### Error State
```tsx
<div className="bg-red-500/10 border border-red-500/20 text-red-400 px-4 py-3 rounded-lg">
  Error message here
</div>
```

### Success State
```tsx
<div className="bg-green-500/10 border border-green-500/20 text-green-400 px-4 py-3 rounded-lg">
  Success message here
</div>
```

---

## Sidebar Navigation (Dashboard)

### Active State
```tsx
<SidebarMenuButton
  isActive={true}
  className="bg-gradient-to-r from-blue-500 to-purple-600 text-white font-medium hover:from-blue-600 hover:to-purple-700"
>
  {/* Icon and text */}
</SidebarMenuButton>
```

### Inactive State
```tsx
<SidebarMenuButton
  className="text-zinc-400 hover:text-white hover:bg-zinc-900"
>
  {/* Icon and text */}
</SidebarMenuButton>
```

---

## Progress Indicators

### Progress Bar
```tsx
<div className="space-y-2">
  <div className="flex items-center justify-between text-sm text-gray-400">
    <span>Progress</span>
    <span>75%</span>
  </div>
  <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
    <div
      className="h-full bg-gradient-to-r from-blue-500 to-purple-600 transition-all duration-300"
      style={{ width: '75%' }}
    />
  </div>
</div>
```

---

## Best Practices

### 1. **Always Use Background System**
Every full-page component should include StarryBackground, GrainTexture, and radial gradients.

### 2. **Z-Index Management**
- Background effects: No z-index or `z-0`
- Content: `relative z-10`
- Fixed elements (header, nav): `relative z-20` if needed

### 3. **Backdrop Blur**
Use `backdrop-blur-sm` on cards/containers for glass-morphism effect:
```tsx
className="bg-zinc-900/80 backdrop-blur-sm"
```

### 4. **Consistent Rounding**
- Buttons: `rounded-lg`
- Cards: `rounded-lg`
- Inputs: `rounded-lg`
- Progress bars: `rounded-full`
- Icons containers: `rounded-lg` or `rounded-full`

### 5. **Hover States**
Always add hover states for interactive elements:
```tsx
className="hover:shadow-2xl hover:shadow-blue-500/50 transition-all"
```

### 6. **Responsive Design**
Use Tailwind responsive prefixes:
```tsx
className="text-4xl md:text-5xl"
className="grid-cols-1 md:grid-cols-2 lg:grid-cols-3"
className="px-6 md:px-8"
```

### 7. **Accessibility**
- Maintain sufficient color contrast
- Use semantic HTML elements
- Include `aria-label` for icon buttons
- Ensure keyboard navigation works

---

## Component Library

Settro uses **shadcn/ui** components. Import them from:
```tsx
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
// etc.
```

Customize shadcn components using className:
```tsx
<Button className="bg-gradient-to-r from-blue-600 to-purple-600">
  Custom Button
</Button>
```

---

## Example: New Page Template

```tsx
import { StarryBackground } from '@/components/ui/starry-background';
import { GrainTexture } from '@/components/ui/grain-texture';
import { Card, CardContent } from '@/components/ui/card';

export default function NewPage() {
  return (
    <div className="min-h-screen bg-black text-white relative overflow-hidden">
      {/* Background system */}
      <StarryBackground />
      <GrainTexture />

      {/* Radial gradients */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-0 left-0 w-[600px] h-[600px] bg-purple-500/10 rounded-full blur-[128px]"></div>
        <div className="absolute bottom-0 right-0 w-[600px] h-[600px] bg-blue-500/10 rounded-full blur-[128px]"></div>
      </div>

      {/* Page content */}
      <div className="relative z-10">
        <div className="max-w-7xl mx-auto p-8">
          <div className="space-y-8">
            {/* Page header */}
            <div>
              <h1 className="text-4xl md:text-5xl font-bold mb-2">
                Page Title
              </h1>
              <p className="text-gray-400 text-lg">
                Page description
              </p>
            </div>

            {/* Page content */}
            <Card className="bg-zinc-900/80 backdrop-blur-sm border-zinc-800">
              <CardContent className="p-6">
                {/* Your content */}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
```

---

## Additional Resources

- **Tailwind CSS Docs**: https://tailwindcss.com/docs
- **shadcn/ui Docs**: https://ui.shadcn.com
- **Framer Motion Docs**: https://www.framer.com/motion

---

## Version History

- **v1.0** (2025-01-30): Initial UI guidelines established after modern SaaS redesign
