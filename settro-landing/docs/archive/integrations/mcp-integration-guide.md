# Settro MCP Integration Guide

This document outlines how various Model Context Protocol (MCP) servers are integrated into the Settro development workflow for optimal productivity and automation.

## MCP Servers Overview

### 1. **Github MCP** - Version Control & CI/CD
**Primary Uses:**
- Implementing GitHub Actions workflows for automated testing and deployment
- Managing branch protection rules and pull request workflows
- Enforcing code review requirements and merge strategies
- Automating release tagging and semantic versioning
- Setting up CI/CD pipelines for staging and production environments

**Workflow Integration:**
- Use for creating PR templates and branch naming conventions
- Automate deployment to Railway on merge to `main` branch
- Run test suites on all PRs before allowing merge
- Implement automated dependency updates and security scanning

**Example Tasks:**
```bash
# Creating a new feature branch with proper naming
# Setting up GitHub Actions for automated testing
# Configuring branch protection for main/staging branches
```

---

### 2. **Linear MCP** - Project & Issue Management
**Primary Uses:**
- Creating and tracking bugs discovered during development or testing
- Managing feature development tickets and epic tracking
- Documenting technical debt and refactoring needs
- Tracking production incidents and their resolutions
- Sprint planning and velocity tracking

**Workflow Integration:**
- Auto-create Linear issues from failed CI/CD runs
- Link commits to Linear tickets for traceability
- Track conversation flow bugs and edge cases
- Document Instagram API rate limit issues
- Manage LLM prompt optimization tasks

**Issue Categories:**
- `BUG` - Production or staging bugs
- `FEATURE` - New functionality from roadmap
- `TECH_DEBT` - Code refactoring and optimization
- `INCIDENT` - Production outages or critical issues
- `ENHANCEMENT` - Improvements to existing features

---

### 3. **Playwright MCP** - E2E Testing & UI Validation
**Primary Uses:**
- Testing the operator dashboard UI/UX
- Visual regression testing for dashboard components
- End-to-end flow testing (webhook → DB → API response)
- Performance testing and load analysis
- Accessibility compliance validation

**Test Scenarios:**
- Dashboard login and authentication flows
- Conversation list loading and filtering
- Real-time message updates via WebSocket
- Human takeover interface functionality
- Analytics dashboard rendering and accuracy

**Example Test Structure:**
```typescript
// tests/e2e/dashboard.spec.ts
// - Test conversation list pagination
// - Test human override functionality
// - Test analytics charts rendering
// - Test real-time updates when new messages arrive
```

---

### 4. **pv-bhat-vibe-check-mcp-server** - Reality Check & Validation
**Primary Uses:**
- Preventing tunnel vision during feature development
- Validating architectural decisions against best practices
- Sanity checking business logic and edge cases
- Reviewing prompt engineering for LLM safety
- Ensuring compliance with Instagram policies before deployment

**Integration Points:**
- Review state machine transitions for logical completeness
- Validate rate limiting strategy against API limits
- Check LLM prompts for potential policy violations
- Review data model for scalability concerns
- Verify security implementations before production

**Critical Checkpoints:**
- Before implementing new conversation states
- After modifying LLM system prompts
- Before increasing rate limit thresholds
- When adding new Instagram API integrations
- During security-sensitive feature development

---

### 5. **Railway MCP** - Infrastructure & Deployment
**Primary Uses:**
- Managing Railway project environments (dev, staging, prod)
- Configuring environment variables securely
- Deploying application services and workers
- Managing PostgreSQL and Redis instances
- Monitoring logs and application metrics
- Setting up custom domains and SSL certificates

**Environment Setup:**
- `development` - Local development with mocked external APIs
- `staging` - Pre-production environment with test Instagram accounts
- `production` - Live environment with client Instagram accounts

**Deployment Strategy:**
```bash
# Deploy to staging on PR merge to staging branch
# Deploy to production on release tag creation
# Auto-rollback on health check failures
# Blue-green deployment for zero-downtime updates
```

**Services Configuration:**
- `settro-api` - Main application server
- `settro-worker` - Background job processor for LLM calls
- `settro-db` - PostgreSQL database
- `settro-redis` - Redis cache and queue

---

### 6. **ref.tools MCP** - API Documentation & Reference
**Primary Uses:**
- Fetching latest Instagram Graph API documentation
- Checking OpenAI API updates and model capabilities
- Validating Calendly webhook payload structures
- Understanding Meta compliance policy updates
- Researching rate limiting best practices

**Key API References:**
- Instagram Graph API v18.0+ documentation
- OpenAI GPT-4/GPT-5 API reference
- Calendly webhook events and API endpoints
- PostgreSQL query optimization guides
- Redis pub/sub patterns for real-time updates

**Usage Pattern:**
```bash
# Before implementing Instagram features
# When updating LLM integration
# When debugging webhook payload issues
# When optimizing database queries
# When implementing new API integrations
```

---

### 7. **Supabase MCP** - Database & Backend Services
**Primary Uses:**
- Creating and managing database migrations
- Running database queries and analytics
- Setting up Row Level Security (RLS) policies
- Managing database backups and point-in-time recovery
- Implementing real-time subscriptions for dashboard updates
- Executing database functions and triggers

**Database Operations:**
- **Migrations**: Create versioned schema changes
- **Queries**: Test and optimize SQL queries
- **Backups**: Schedule automated backups
- **Monitoring**: Track query performance and connection pools
- **Security**: Implement RLS for multi-tenant isolation

**Example Migrations:**
```sql
-- migrations/001_initial_schema.sql
-- migrations/002_add_state_machine_fields.sql
-- migrations/003_add_booking_reminders.sql
-- migrations/004_add_analytics_events.sql
```

**Real-time Features:**
- Live conversation updates in operator dashboard
- Real-time booking notifications
- Live analytics and metrics updates
- System health status monitoring

---

## Integration Workflows

### Feature Development Workflow
1. **Linear**: Create feature ticket from roadmap
2. **Github**: Create feature branch with Linear ticket reference
3. **ref.tools**: Research API documentation for feature requirements
4. **Supabase**: Create database migrations if needed
5. **Code**: Implement feature with tests
6. **Playwright**: Add E2E tests for user-facing features
7. **vibe-check**: Review implementation for edge cases
8. **Github**: Create PR and run CI/CD tests
9. **Railway**: Deploy to staging environment
10. **Linear**: Update ticket status and close on production deploy

### Bug Fix Workflow
1. **Linear**: Bug reported or discovered
2. **Railway**: Check production logs and metrics
3. **Github**: Create bugfix branch
4. **Supabase**: Query database to reproduce issue
5. **Code**: Fix bug and add regression tests
6. **Playwright**: Add E2E test to prevent regression
7. **Github**: Create PR with Linear issue reference
8. **Railway**: Deploy hotfix to production
9. **Linear**: Close bug and document resolution

### Infrastructure Changes Workflow
1. **vibe-check**: Validate infrastructure change necessity
2. **Railway**: Create new environment or service
3. **Supabase**: Migrate data if needed
4. **Github**: Update infrastructure as code
5. **Railway**: Deploy and monitor health checks
6. **Linear**: Document infrastructure change

---

## Best Practices

### Security
- Never commit secrets - use Railway environment variables
- Use Supabase RLS for data access control
- Review all external API integrations with ref.tools
- Validate webhook signatures from Instagram and Calendly

### Quality Assurance
- All features must have Playwright E2E tests
- Use vibe-check before major architectural changes
- Track all bugs in Linear with reproduction steps
- Monitor Railway logs for production issues

### Compliance
- Verify Instagram API usage with ref.tools documentation
- Use vibe-check to validate rate limiting strategies
- Document all compliance decisions in Linear tickets
- Test with staging Instagram test accounts on Railway

### Deployment
- Use Github Actions for automated deployments to Railway
- Run full test suite before production deploys
- Monitor Railway health checks after deployment
- Document deployment issues in Linear for retrospectives

---

## MCP Integration Checklist for /init Setup

When running `/init` to create a `CLAUDE.md` file, ensure these MCP integrations are documented:

- [ ] Github MCP configured for repository access
- [ ] Linear workspace connected with API token
- [ ] Playwright installed and configured for E2E tests
- [ ] vibe-check server accessible for sanity checks
- [ ] Railway CLI authenticated and linked to project
- [ ] ref.tools MCP configured for documentation access
- [ ] Supabase project connected with database credentials

---

## Future MCP Integrations

As Settro evolves, consider adding:
- **Sentry MCP**: Error tracking and monitoring
- **Stripe MCP**: Payment processing for SaaS billing
- **Slack MCP**: Team notifications and alerts
- **Figma MCP**: Design system sync for dashboard UI

---

## Support & Documentation

For detailed MCP setup instructions, see:
- Individual MCP server documentation in `docs/mcp/`
- Environment setup guide in `docs/SETUP.md`
- Troubleshooting guide in `docs/TROUBLESHOOTING.md`

---

**Last Updated**: 2025-10-25
**Version**: 1.0.0
**Maintained By**: Settro Engineering Team
