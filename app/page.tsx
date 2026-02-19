'use client'

import { useState, useEffect } from 'react'
import { callAIAgent, AIAgentResponse } from '@/lib/aiAgent'
import { useLyzrAgentEvents } from '@/lib/lyzrAgentEvents'
import { AgentActivityPanel } from '@/components/AgentActivityPanel'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { VscDashboard, VscSearch, VscSettingsGear, VscAdd, VscClose, VscCheck, VscSync, VscLinkExternal, VscChevronRight, VscChevronLeft, VscWarning, VscInfo } from 'react-icons/vsc'
import { SiNotion, SiSlack } from 'react-icons/si'
import { HiOutlineDocumentText, HiOutlineClock } from 'react-icons/hi2'

// --- Constants ---
const DECISION_SYNC_MANAGER_ID = '6996b3f2447fb92a7798a196'
const DOCUMENTATION_SEARCH_ID = '6996b3f312a930b84fc6281e'

// --- Types ---
interface ActionItem {
  task: string
  owner: string
  status: string
}

interface SyncResult {
  decision_title?: string
  decision_summary?: string
  action_items?: ActionItem[]
  notion_sync_status?: string
  slack_alert_status?: string
  notion_link?: string
  slack_message_link?: string
  overall_status?: string
}

interface SearchResultItem {
  title?: string
  snippet?: string
  source_type?: string
  source_url?: string
  date?: string
}

interface SearchResult {
  query?: string
  results?: SearchResultItem[]
  total_results?: number
  message?: string
}

interface ActivityEntry {
  id: string
  title: string
  timestamp: string
  status: 'success' | 'partial' | 'failed'
  notionLink?: string
  slackLink?: string
  notionStatus?: string
  slackStatus?: string
  summary?: string
}

interface Settings {
  notionDbId: string
  slackChannel: string
}

// --- Utility: Parse Agent Response ---
function parseAgentResponse(result: AIAgentResponse): Record<string, any> {
  if (!result.success) return {}

  let data = result?.response?.result

  if (typeof data === 'string') {
    try {
      data = JSON.parse(data)
    } catch {
      return { message: data }
    }
  }

  if (data?.result && typeof data.result === 'object') {
    data = data.result
  }

  return data || {}
}

// --- Utility: Format Timestamp ---
function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso)
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + ' at ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  } catch {
    return iso
  }
}

// --- Markdown Renderer ---
function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## '))
          return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# '))
          return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* '))
          return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line))
          return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part
  )
}

// --- Sample Data ---
const SAMPLE_ACTIVITY: ActivityEntry[] = [
  {
    id: 'sample-1',
    title: 'Migrate auth to OAuth2',
    timestamp: new Date(Date.now() - 3600000).toISOString(),
    status: 'success',
    notionLink: 'https://notion.so/example-1',
    slackLink: 'https://slack.com/example-1',
    notionStatus: 'synced',
    slackStatus: 'delivered',
    summary: 'Decision to migrate all authentication flows from session-based auth to OAuth2 with PKCE. Action items assigned to 3 team members.',
  },
  {
    id: 'sample-2',
    title: 'Adopt PostgreSQL for analytics',
    timestamp: new Date(Date.now() - 7200000).toISOString(),
    status: 'partial',
    notionLink: 'https://notion.so/example-2',
    notionStatus: 'synced',
    slackStatus: 'failed',
    summary: 'Decided to adopt PostgreSQL with TimescaleDB extension for analytics workloads. Slack notification failed due to channel permissions.',
  },
  {
    id: 'sample-3',
    title: 'Microservices communication via gRPC',
    timestamp: new Date(Date.now() - 86400000).toISOString(),
    status: 'success',
    notionLink: 'https://notion.so/example-3',
    slackLink: 'https://slack.com/example-3',
    notionStatus: 'synced',
    slackStatus: 'delivered',
    summary: 'Adopted gRPC for inter-service communication replacing REST. Protobuf schema registry to be maintained by platform team.',
  },
]

const SAMPLE_SEARCH_RESULTS: SearchResultItem[] = [
  { title: 'OAuth2 Migration Plan', snippet: 'Detailed plan for migrating authentication from session-based to OAuth2 with PKCE flow...', source_type: 'notion', source_url: 'https://notion.so/oauth2-migration', date: '2026-02-15' },
  { title: '#arch-decisions: OAuth2 Discussion', snippet: 'Thread discussing trade-offs between OAuth2 and SAML for enterprise SSO...', source_type: 'slack', source_url: 'https://slack.com/oauth2-discussion', date: '2026-02-14' },
  { title: 'API Gateway Authentication Spec', snippet: 'Specification for API gateway authentication middleware supporting multiple auth providers...', source_type: 'notion', source_url: 'https://notion.so/api-gateway-auth', date: '2026-02-10' },
]

// --- Sidebar Navigation ---
type NavSection = 'dashboard' | 'search' | 'settings'

function SidebarNav({ activeSection, onNavigate, collapsed, onToggleCollapse }: { activeSection: NavSection; onNavigate: (s: NavSection) => void; collapsed: boolean; onToggleCollapse: () => void }) {
  const items: { key: NavSection; label: string; icon: React.ReactNode }[] = [
    { key: 'dashboard', label: 'Dashboard', icon: <VscDashboard className="w-5 h-5" /> },
    { key: 'search', label: 'Search', icon: <VscSearch className="w-5 h-5" /> },
    { key: 'settings', label: 'Settings', icon: <VscSettingsGear className="w-5 h-5" /> },
  ]

  return (
    <div className="flex flex-col h-full bg-card border-r border-border">
      <div className="p-4 border-b border-border flex items-center justify-between">
        {!collapsed && (
          <div className="flex items-center gap-2">
            <VscSync className="w-6 h-6 text-primary" />
            <span className="font-serif font-bold text-lg tracking-tight text-foreground">ArchSync</span>
          </div>
        )}
        {collapsed && <VscSync className="w-6 h-6 text-primary mx-auto" />}
        <button onClick={onToggleCollapse} className="p-1 hover:bg-secondary transition-colors" aria-label="Toggle sidebar">
          {collapsed ? <VscChevronRight className="w-4 h-4 text-muted-foreground" /> : <VscChevronLeft className="w-4 h-4 text-muted-foreground" />}
        </button>
      </div>
      <nav className="flex-1 py-2">
        {items.map((item) => (
          <button
            key={item.key}
            onClick={() => onNavigate(item.key)}
            className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${activeSection === item.key ? 'bg-secondary text-primary border-l-2 border-primary' : 'text-muted-foreground hover:bg-secondary/50 hover:text-foreground border-l-2 border-transparent'}`}
          >
            {item.icon}
            {!collapsed && <span>{item.label}</span>}
          </button>
        ))}
      </nav>
      {!collapsed && (
        <div className="p-4 border-t border-border">
          <div className="space-y-2">
            <p className="text-xs font-mono text-muted-foreground uppercase tracking-wider">Agents</p>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs">
                <div className="w-1.5 h-1.5 bg-accent" />
                <span className="text-foreground font-mono text-xs">Decision Sync Manager</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <div className="w-1.5 h-1.5 bg-accent" />
                <span className="text-foreground font-mono text-xs">Doc Search Agent</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <div className="w-1.5 h-1.5 bg-muted-foreground" />
                <span className="text-muted-foreground font-mono text-xs">Notion Sync (sub)</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <div className="w-1.5 h-1.5 bg-muted-foreground" />
                <span className="text-muted-foreground font-mono text-xs">Slack Alert (sub)</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// --- Dashboard Section ---
function DashboardSection({
  sampleMode,
  activity,
  setActivity,
  settings,
  sessionId,
  setSessionId,
  agentActivity,
}: {
  sampleMode: boolean
  activity: ActivityEntry[]
  setActivity: React.Dispatch<React.SetStateAction<ActivityEntry[]>>
  settings: Settings
  sessionId: string | null
  setSessionId: (s: string | null) => void
  agentActivity: ReturnType<typeof useLyzrAgentEvents>
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [actionItems, setActionItems] = useState<{ task: string; owner: string }[]>([{ task: '', owner: '' }])
  const [notionDbId, setNotionDbId] = useState('')
  const [slackChannel, setSlackChannel] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  useEffect(() => {
    if (settings.notionDbId) setNotionDbId(settings.notionDbId)
    if (settings.slackChannel) setSlackChannel(settings.slackChannel)
  }, [settings.notionDbId, settings.slackChannel])

  useEffect(() => {
    if (sampleMode) {
      setTitle('Migrate auth to OAuth2')
      setDescription('We have decided to migrate all user authentication flows from session-based auth to OAuth2 with PKCE. This will improve security posture and enable third-party integrations.')
      setActionItems([
        { task: 'Draft OAuth2 provider configuration', owner: 'Alice Chen' },
        { task: 'Update API gateway middleware', owner: 'Bob Smith' },
        { task: 'Write migration scripts for existing sessions', owner: 'Carlos Diaz' },
      ])
      setNotionDbId('abc123def456')
      setSlackChannel('#architecture-decisions')
    } else {
      setTitle('')
      setDescription('')
      setActionItems([{ task: '', owner: '' }])
      if (!settings.notionDbId) setNotionDbId('')
      if (!settings.slackChannel) setSlackChannel('')
    }
  }, [sampleMode, settings.notionDbId, settings.slackChannel])

  const addActionItem = () => {
    setActionItems(prev => [...prev, { task: '', owner: '' }])
  }

  const removeActionItem = (index: number) => {
    setActionItems(prev => prev.filter((_, i) => i !== index))
  }

  const updateActionItem = (index: number, field: 'task' | 'owner', value: string) => {
    setActionItems(prev => prev.map((item, i) => i === index ? { ...item, [field]: value } : item))
  }

  const handleSync = async () => {
    if (!title.trim()) return
    setSyncing(true)
    setSyncResult(null)
    setSyncError(null)
    setActiveAgentId(DECISION_SYNC_MANAGER_ID)
    agentActivity.setProcessing(true)

    const itemsForMessage = actionItems.filter(ai => ai.task.trim())
    const message = `Sync this architecture decision:
Title: ${title}
Description: ${description}
Action Items: ${JSON.stringify(itemsForMessage.map(ai => ({ task: ai.task, owner: ai.owner, status: 'pending' })))}
Notion Database ID: ${notionDbId}
Slack Channel: ${slackChannel}`

    try {
      const result = await callAIAgent(message, DECISION_SYNC_MANAGER_ID)

      if (result?.session_id) {
        setSessionId(result.session_id)
      }

      const data = parseAgentResponse(result)
      setSyncResult(data as SyncResult)

      const overallStatus = (data?.overall_status ?? '').toLowerCase()
      const notionStatus = (data?.notion_sync_status ?? '').toLowerCase()
      const slackStatus = (data?.slack_alert_status ?? '').toLowerCase()

      let entryStatus: 'success' | 'partial' | 'failed' = 'success'
      if (overallStatus.includes('fail') || (notionStatus.includes('fail') && slackStatus.includes('fail'))) {
        entryStatus = 'failed'
      } else if (notionStatus.includes('fail') || slackStatus.includes('fail') || overallStatus.includes('partial')) {
        entryStatus = 'partial'
      }

      const newEntry: ActivityEntry = {
        id: Date.now().toString(),
        title: data?.decision_title ?? title,
        timestamp: new Date().toISOString(),
        status: entryStatus,
        notionLink: data?.notion_link,
        slackLink: data?.slack_message_link,
        notionStatus: data?.notion_sync_status,
        slackStatus: data?.slack_alert_status,
        summary: data?.decision_summary,
      }
      setActivity(prev => [newEntry, ...prev])
    } catch (err: any) {
      setSyncError(err?.message ?? 'Sync failed. Please try again.')
    } finally {
      setSyncing(false)
      setActiveAgentId(null)
      agentActivity.setProcessing(false)
    }
  }

  const displayActivity = sampleMode && activity.length === 0 ? SAMPLE_ACTIVITY : activity

  return (
    <div className="flex flex-col lg:flex-row gap-6 h-full">
      {/* Left column: Decision Capture Form */}
      <div className="lg:w-[60%] flex flex-col gap-4">
        <Card className="border-border bg-card">
          <CardHeader className="pb-3">
            <CardTitle className="font-serif text-lg flex items-center gap-2">
              <HiOutlineDocumentText className="w-5 h-5 text-primary" />
              Capture Architecture Decision
            </CardTitle>
            <CardDescription className="text-muted-foreground text-xs font-mono">
              Document a decision and sync it to Notion and Slack in one step.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="decision-title" className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-1.5 block">Decision Title *</Label>
              <Input
                id="decision-title"
                placeholder="e.g., Migrate auth to OAuth2"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="bg-secondary border-border text-foreground placeholder:text-muted-foreground font-mono text-sm"
              />
            </div>

            <div>
              <Label htmlFor="decision-desc" className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-1.5 block">Description</Label>
              <Textarea
                id="decision-desc"
                placeholder="Provide context for this architecture decision..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                className="bg-secondary border-border text-foreground placeholder:text-muted-foreground font-mono text-sm resize-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <Label className="text-xs font-mono uppercase tracking-wider text-muted-foreground">Action Items</Label>
                <Button variant="ghost" size="sm" onClick={addActionItem} className="h-7 text-xs text-primary hover:text-primary hover:bg-secondary">
                  <VscAdd className="w-3.5 h-3.5 mr-1" /> Add Item
                </Button>
              </div>
              <div className="space-y-2">
                {actionItems.map((item, index) => (
                  <div key={index} className="flex gap-2 items-center">
                    <Input
                      placeholder="Task description"
                      value={item.task}
                      onChange={(e) => updateActionItem(index, 'task', e.target.value)}
                      className="flex-1 bg-secondary border-border text-foreground placeholder:text-muted-foreground font-mono text-sm"
                    />
                    <Input
                      placeholder="Owner"
                      value={item.owner}
                      onChange={(e) => updateActionItem(index, 'owner', e.target.value)}
                      className="w-36 bg-secondary border-border text-foreground placeholder:text-muted-foreground font-mono text-sm"
                    />
                    {actionItems.length > 1 && (
                      <Button variant="ghost" size="sm" onClick={() => removeActionItem(index)} className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10">
                        <VscClose className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <Separator className="bg-border" />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="notion-db" className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1.5">
                  <SiNotion className="w-3.5 h-3.5" /> Notion Database ID
                </Label>
                <Input
                  id="notion-db"
                  placeholder="abc123def456"
                  value={notionDbId}
                  onChange={(e) => setNotionDbId(e.target.value)}
                  className="bg-secondary border-border text-foreground placeholder:text-muted-foreground font-mono text-sm"
                />
              </div>
              <div>
                <Label htmlFor="slack-ch" className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1.5">
                  <SiSlack className="w-3.5 h-3.5" /> Slack Channel
                </Label>
                <Input
                  id="slack-ch"
                  placeholder="#architecture-decisions"
                  value={slackChannel}
                  onChange={(e) => setSlackChannel(e.target.value)}
                  className="bg-secondary border-border text-foreground placeholder:text-muted-foreground font-mono text-sm"
                />
              </div>
            </div>

            <Button
              onClick={handleSync}
              disabled={syncing || !title.trim()}
              className="w-full bg-primary text-primary-foreground hover:bg-primary/90 font-mono font-bold tracking-wider uppercase text-sm h-10"
            >
              {syncing ? (
                <span className="flex items-center gap-2">
                  <VscSync className="w-4 h-4 animate-spin" />
                  Syncing Decision...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <VscSync className="w-4 h-4" />
                  Sync Decision
                </span>
              )}
            </Button>

            {/* Sync Success Banner */}
            {syncResult && !syncError && (
              <div className="border border-accent/40 bg-accent/10 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <VscCheck className="w-5 h-5 text-accent" />
                  <span className="font-mono font-bold text-sm text-accent">Sync Complete</span>
                  {syncResult.overall_status && (
                    <Badge variant="outline" className="ml-auto text-xs font-mono border-accent text-accent">{syncResult.overall_status}</Badge>
                  )}
                </div>
                {syncResult.decision_title && (
                  <p className="text-sm font-semibold text-foreground">{syncResult.decision_title}</p>
                )}
                {syncResult.decision_summary && (
                  <div className="text-muted-foreground">{renderMarkdown(syncResult.decision_summary)}</div>
                )}
                {Array.isArray(syncResult.action_items) && syncResult.action_items.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">Action Items Synced</p>
                    {syncResult.action_items.map((ai, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-xs font-mono">
                        <VscCheck className="w-3 h-3 text-accent flex-shrink-0" />
                        <span className="text-foreground">{ai?.task ?? 'Untitled task'}</span>
                        {ai?.owner && <span className="text-muted-foreground">({ai.owner})</span>}
                        {ai?.status && <Badge variant="secondary" className="text-xs ml-auto">{ai.status}</Badge>}
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-3 pt-1">
                  {syncResult.notion_sync_status && (
                    <div className="flex items-center gap-1.5 text-xs font-mono">
                      <SiNotion className="w-3.5 h-3.5" />
                      <span className="text-muted-foreground">Notion:</span>
                      <span className="text-foreground">{syncResult.notion_sync_status}</span>
                    </div>
                  )}
                  {syncResult.slack_alert_status && (
                    <div className="flex items-center gap-1.5 text-xs font-mono">
                      <SiSlack className="w-3.5 h-3.5" />
                      <span className="text-muted-foreground">Slack:</span>
                      <span className="text-foreground">{syncResult.slack_alert_status}</span>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {syncResult.notion_link && (
                    <a href={syncResult.notion_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-mono text-primary hover:underline">
                      <SiNotion className="w-3 h-3" /> Open in Notion <VscLinkExternal className="w-3 h-3" />
                    </a>
                  )}
                  {syncResult.slack_message_link && (
                    <a href={syncResult.slack_message_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-mono text-primary hover:underline">
                      <SiSlack className="w-3 h-3" /> Open in Slack <VscLinkExternal className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Sync Error Banner */}
            {syncError && (
              <div className="border border-destructive/40 bg-destructive/10 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <VscWarning className="w-5 h-5 text-destructive" />
                  <span className="font-mono font-bold text-sm text-destructive">Sync Failed</span>
                </div>
                <p className="text-sm text-muted-foreground font-mono">{syncError}</p>
                <Button variant="outline" size="sm" onClick={handleSync} className="mt-2 text-xs font-mono border-destructive text-destructive hover:bg-destructive/10">
                  <VscSync className="w-3.5 h-3.5 mr-1" /> Retry
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Right column: Recent Activity */}
      <div className="lg:w-[40%] flex flex-col">
        <Card className="border-border bg-card flex-1 flex flex-col">
          <CardHeader className="pb-3">
            <CardTitle className="font-serif text-lg flex items-center gap-2">
              <HiOutlineClock className="w-5 h-5 text-primary" />
              Recent Activity
            </CardTitle>
            <CardDescription className="text-muted-foreground text-xs font-mono">
              History of synced architecture decisions.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1 min-h-0">
            <ScrollArea className="h-[500px]">
              {displayActivity.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <VscSync className="w-10 h-10 text-muted-foreground/40 mb-3" />
                  <p className="text-sm font-mono text-muted-foreground">No synced decisions yet.</p>
                  <p className="text-xs text-muted-foreground/60 font-mono mt-1">Sync your first decision to see it here.</p>
                </div>
              ) : (
                <div className="space-y-3 pr-3">
                  {displayActivity.map((entry) => (
                    <div key={entry.id} className="border border-border p-3 space-y-2 hover:border-muted transition-colors">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-foreground leading-tight">{entry.title}</p>
                        <Badge
                          variant={entry.status === 'success' ? 'default' : entry.status === 'partial' ? 'secondary' : 'destructive'}
                          className="text-xs font-mono shrink-0"
                        >
                          {entry.status}
                        </Badge>
                      </div>
                      <p className="text-xs font-mono text-muted-foreground">{formatTimestamp(entry.timestamp)}</p>
                      {entry.summary && <p className="text-xs text-muted-foreground leading-relaxed">{entry.summary}</p>}
                      <div className="flex flex-wrap gap-2">
                        {entry.notionStatus && (
                          <span className="inline-flex items-center gap-1 text-xs font-mono text-muted-foreground">
                            <SiNotion className="w-3 h-3" /> {entry.notionStatus}
                          </span>
                        )}
                        {entry.slackStatus && (
                          <span className="inline-flex items-center gap-1 text-xs font-mono text-muted-foreground">
                            <SiSlack className="w-3 h-3" /> {entry.slackStatus}
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        {entry.notionLink && (
                          <a href={entry.notionLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-mono text-primary hover:underline">
                            <SiNotion className="w-3 h-3" /> Notion <VscLinkExternal className="w-2.5 h-2.5" />
                          </a>
                        )}
                        {entry.slackLink && (
                          <a href={entry.slackLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-mono text-primary hover:underline">
                            <SiSlack className="w-3 h-3" /> Slack <VscLinkExternal className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

// --- Search Section ---
function SearchSection({ sampleMode }: { sampleMode: boolean }) {
  const [query, setQuery] = useState('')
  const [sourceFilter, setSourceFilter] = useState<'all' | 'notion' | 'slack'>('all')
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<SearchResultItem[]>([])
  const [totalResults, setTotalResults] = useState<number>(0)
  const [searchMessage, setSearchMessage] = useState<string | null>(null)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(false)

  useEffect(() => {
    if (sampleMode) {
      setQuery('OAuth2 authentication migration')
      setResults(SAMPLE_SEARCH_RESULTS)
      setTotalResults(3)
      setSearchMessage('Found 3 results across Notion and Slack.')
      setHasSearched(true)
    } else {
      setQuery('')
      setResults([])
      setTotalResults(0)
      setSearchMessage(null)
      setHasSearched(false)
    }
  }, [sampleMode])

  const handleSearch = async () => {
    if (!query.trim()) return
    setSearching(true)
    setSearchError(null)
    setSearchMessage(null)
    setHasSearched(true)

    let searchQuery = query
    if (sourceFilter === 'notion') {
      searchQuery = `Search only in Notion: ${query}`
    } else if (sourceFilter === 'slack') {
      searchQuery = `Search only in Slack: ${query}`
    }

    try {
      const result = await callAIAgent(searchQuery, DOCUMENTATION_SEARCH_ID)
      const data = parseAgentResponse(result) as SearchResult

      const parsedResults = Array.isArray(data?.results) ? data.results : []
      setResults(parsedResults)
      setTotalResults(typeof data?.total_results === 'number' ? data.total_results : parsedResults.length)
      setSearchMessage(data?.message ?? null)
    } catch (err: any) {
      setSearchError(err?.message ?? 'Search failed. Please try again.')
    } finally {
      setSearching(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSearch()
  }

  const filterOptions: { key: 'all' | 'notion' | 'slack'; label: string; icon?: React.ReactNode }[] = [
    { key: 'all', label: 'All Sources' },
    { key: 'notion', label: 'Notion', icon: <SiNotion className="w-3 h-3" /> },
    { key: 'slack', label: 'Slack', icon: <SiSlack className="w-3 h-3" /> },
  ]

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <Card className="border-border bg-card">
        <CardHeader className="pb-3">
          <CardTitle className="font-serif text-lg flex items-center gap-2">
            <VscSearch className="w-5 h-5 text-primary" />
            Search Documentation
          </CardTitle>
          <CardDescription className="text-muted-foreground text-xs font-mono">
            Search across Notion pages and Slack discussions for architecture decisions and documentation.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            <Input
              placeholder="Search architecture decisions, docs, discussions..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              className="flex-1 bg-secondary border-border text-foreground placeholder:text-muted-foreground font-mono text-sm"
            />
            <Button
              onClick={handleSearch}
              disabled={searching || !query.trim()}
              className="bg-primary text-primary-foreground hover:bg-primary/90 font-mono font-bold uppercase text-sm px-6"
            >
              {searching ? <VscSync className="w-4 h-4 animate-spin" /> : <VscSearch className="w-4 h-4" />}
            </Button>
          </div>
          <div className="flex gap-2">
            {filterOptions.map((opt) => (
              <button
                key={opt.key}
                onClick={() => setSourceFilter(opt.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border transition-colors ${sourceFilter === opt.key ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground hover:border-muted'}`}
              >
                {opt.icon}
                {opt.label}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Search Error */}
      {searchError && (
        <div className="border border-destructive/40 bg-destructive/10 p-4">
          <div className="flex items-center gap-2">
            <VscWarning className="w-5 h-5 text-destructive" />
            <span className="font-mono font-bold text-sm text-destructive">Search Failed</span>
          </div>
          <p className="text-sm text-muted-foreground font-mono mt-1">{searchError}</p>
        </div>
      )}

      {/* Search Results */}
      {searching && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="border-border bg-card">
              <CardContent className="p-4 space-y-2">
                <Skeleton className="h-4 w-3/4 bg-muted" />
                <Skeleton className="h-3 w-full bg-muted" />
                <Skeleton className="h-3 w-1/2 bg-muted" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {!searching && hasSearched && (
        <>
          {searchMessage && (
            <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
              <VscInfo className="w-3.5 h-3.5" />
              {searchMessage}
              {totalResults > 0 && <span className="ml-auto">{totalResults} result{totalResults !== 1 ? 's' : ''}</span>}
            </div>
          )}

          {results.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <VscSearch className="w-10 h-10 text-muted-foreground/40 mb-3" />
              <p className="text-sm font-mono text-muted-foreground">No matching documentation found.</p>
              <p className="text-xs text-muted-foreground/60 font-mono mt-1">Try adjusting your search terms or filters.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {results.map((item, idx) => {
                const isNotion = (item?.source_type ?? '').toLowerCase().includes('notion')
                const isSlack = (item?.source_type ?? '').toLowerCase().includes('slack')
                return (
                  <Card key={idx} className="border-border bg-card hover:border-muted transition-colors">
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2">
                          {isNotion && <SiNotion className="w-4 h-4 text-foreground flex-shrink-0" />}
                          {isSlack && <SiSlack className="w-4 h-4 text-foreground flex-shrink-0" />}
                          {!isNotion && !isSlack && <HiOutlineDocumentText className="w-4 h-4 text-foreground flex-shrink-0" />}
                          <h3 className="text-sm font-semibold text-foreground">{item?.title ?? 'Untitled'}</h3>
                        </div>
                        <Badge variant="outline" className="text-xs font-mono shrink-0 border-border text-muted-foreground">
                          {item?.source_type ?? 'unknown'}
                        </Badge>
                      </div>
                      {item?.snippet && (
                        <p className="text-xs text-muted-foreground leading-relaxed">{item.snippet}</p>
                      )}
                      <div className="flex items-center justify-between">
                        {item?.date && (
                          <span className="text-xs font-mono text-muted-foreground">{item.date}</span>
                        )}
                        {item?.source_url && (
                          <a href={item.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-mono text-primary hover:underline">
                            Open <VscLinkExternal className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </>
      )}

      {!searching && !hasSearched && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <VscSearch className="w-10 h-10 text-muted-foreground/40 mb-3" />
          <p className="text-sm font-mono text-muted-foreground">Search your architecture documentation.</p>
          <p className="text-xs text-muted-foreground/60 font-mono mt-1">Enter a query above to search across Notion and Slack.</p>
        </div>
      )}
    </div>
  )
}

// --- Settings Section ---
function SettingsSection({ settings, setSettings }: { settings: Settings; setSettings: (s: Settings) => void }) {
  const [localNotionId, setLocalNotionId] = useState(settings.notionDbId)
  const [localSlackChannel, setLocalSlackChannel] = useState(settings.slackChannel)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setLocalNotionId(settings.notionDbId)
    setLocalSlackChannel(settings.slackChannel)
  }, [settings.notionDbId, settings.slackChannel])

  const handleSave = () => {
    const newSettings: Settings = { notionDbId: localNotionId, slackChannel: localSlackChannel }
    setSettings(newSettings)
    try {
      localStorage.setItem('archsync_settings', JSON.stringify(newSettings))
    } catch {}
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <Card className="border-border bg-card">
        <CardHeader className="pb-3">
          <CardTitle className="font-serif text-lg flex items-center gap-2">
            <SiNotion className="w-5 h-5" />
            Notion Configuration
          </CardTitle>
          <CardDescription className="text-muted-foreground text-xs font-mono">
            Set your default Notion database ID for syncing architecture decisions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Label htmlFor="settings-notion" className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-1.5 block">Default Database ID</Label>
          <Input
            id="settings-notion"
            placeholder="Enter your Notion database ID"
            value={localNotionId}
            onChange={(e) => setLocalNotionId(e.target.value)}
            className="bg-secondary border-border text-foreground placeholder:text-muted-foreground font-mono text-sm"
          />
        </CardContent>
      </Card>

      <Card className="border-border bg-card">
        <CardHeader className="pb-3">
          <CardTitle className="font-serif text-lg flex items-center gap-2">
            <SiSlack className="w-5 h-5" />
            Slack Configuration
          </CardTitle>
          <CardDescription className="text-muted-foreground text-xs font-mono">
            Set your default Slack channel for decision notifications.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Label htmlFor="settings-slack" className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-1.5 block">Default Channel</Label>
          <Input
            id="settings-slack"
            placeholder="#architecture-decisions"
            value={localSlackChannel}
            onChange={(e) => setLocalSlackChannel(e.target.value)}
            className="bg-secondary border-border text-foreground placeholder:text-muted-foreground font-mono text-sm"
          />
        </CardContent>
      </Card>

      <Button
        onClick={handleSave}
        className="w-full bg-primary text-primary-foreground hover:bg-primary/90 font-mono font-bold tracking-wider uppercase text-sm h-10"
      >
        {saved ? (
          <span className="flex items-center gap-2">
            <VscCheck className="w-4 h-4" /> Defaults Saved
          </span>
        ) : (
          'Save Defaults'
        )}
      </Button>

      {saved && (
        <div className="border border-accent/40 bg-accent/10 p-3 flex items-center gap-2">
          <VscCheck className="w-4 h-4 text-accent" />
          <span className="text-xs font-mono text-accent">Settings saved to local storage. They will auto-fill on the Dashboard.</span>
        </div>
      )}
    </div>
  )
}

// --- Main Page ---
export default function Page() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [sampleMode, setSampleMode] = useState(false)
  const [activity, setActivity] = useState<ActivityEntry[]>([])
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [settings, setSettings] = useState<Settings>({ notionDbId: '', slackChannel: '' })

  const agentActivity = useLyzrAgentEvents(sessionId)

  // Load settings and activity from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem('archsync_settings')
      if (stored) {
        const parsed = JSON.parse(stored)
        setSettings({ notionDbId: parsed?.notionDbId ?? '', slackChannel: parsed?.slackChannel ?? '' })
      }
    } catch {}
    try {
      const storedActivity = localStorage.getItem('archsync_activity')
      if (storedActivity) {
        const parsed = JSON.parse(storedActivity)
        if (Array.isArray(parsed)) setActivity(parsed)
      }
    } catch {}
  }, [])

  // Persist activity to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('archsync_activity', JSON.stringify(activity))
    } catch {}
  }, [activity])

  const sectionTitles: Record<NavSection, string> = {
    dashboard: 'Dashboard',
    search: 'Search',
    settings: 'Settings',
  }

  return (
    <div className="flex h-screen bg-background text-foreground overflow-hidden">
      {/* Sidebar */}
      <div className={`hidden md:flex flex-col flex-shrink-0 transition-all duration-200 ${sidebarCollapsed ? 'w-16' : 'w-60'}`}>
        <SidebarNav
          activeSection={activeSection}
          onNavigate={setActiveSection}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed(prev => !prev)}
        />
      </div>

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <header className="flex items-center justify-between px-6 py-3 border-b border-border bg-card flex-shrink-0">
          <div className="flex items-center gap-3">
            {/* Mobile menu button */}
            <button onClick={() => setSidebarCollapsed(prev => !prev)} className="md:hidden p-1.5 hover:bg-secondary transition-colors">
              <VscDashboard className="w-5 h-5 text-foreground" />
            </button>
            <h1 className="font-serif font-bold text-base text-foreground">{sectionTitles[activeSection]}</h1>
          </div>
          <div className="flex items-center gap-4">
            {/* Integration Status Badges */}
            <div className="hidden sm:flex items-center gap-2">
              <Badge variant="outline" className="text-xs font-mono border-border text-muted-foreground gap-1.5">
                <SiNotion className="w-3 h-3" /> Notion
              </Badge>
              <Badge variant="outline" className="text-xs font-mono border-border text-muted-foreground gap-1.5">
                <SiSlack className="w-3 h-3" /> Slack
              </Badge>
            </div>
            <Separator orientation="vertical" className="h-5 bg-border hidden sm:block" />
            {/* Sample Data Toggle */}
            <div className="flex items-center gap-2">
              <Label htmlFor="sample-toggle" className="text-xs font-mono text-muted-foreground cursor-pointer">Sample Data</Label>
              <Switch
                id="sample-toggle"
                checked={sampleMode}
                onCheckedChange={setSampleMode}
              />
            </div>
          </div>
        </header>

        {/* Mobile navigation */}
        <div className="md:hidden flex border-b border-border bg-card">
          <button onClick={() => setActiveSection('dashboard')} className={`flex-1 py-2.5 text-xs font-mono text-center border-b-2 transition-colors ${activeSection === 'dashboard' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}>
            Dashboard
          </button>
          <button onClick={() => setActiveSection('search')} className={`flex-1 py-2.5 text-xs font-mono text-center border-b-2 transition-colors ${activeSection === 'search' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}>
            Search
          </button>
          <button onClick={() => setActiveSection('settings')} className={`flex-1 py-2.5 text-xs font-mono text-center border-b-2 transition-colors ${activeSection === 'settings' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}>
            Settings
          </button>
        </div>

        {/* Content */}
        <main className="flex-1 overflow-y-auto p-6">
          {activeSection === 'dashboard' && (
            <DashboardSection
              sampleMode={sampleMode}
              activity={activity}
              setActivity={setActivity}
              settings={settings}
              sessionId={sessionId}
              setSessionId={setSessionId}
              agentActivity={agentActivity}
            />
          )}
          {activeSection === 'search' && (
            <SearchSection sampleMode={sampleMode} />
          )}
          {activeSection === 'settings' && (
            <SettingsSection settings={settings} setSettings={setSettings} />
          )}
        </main>
      </div>

      {/* Agent Activity Panel */}
      <AgentActivityPanel
        isConnected={agentActivity.isConnected}
        events={agentActivity.events}
        thinkingEvents={agentActivity.thinkingEvents}
        lastThinkingMessage={agentActivity.lastThinkingMessage}
        activeAgentId={agentActivity.activeAgentId}
        activeAgentName={agentActivity.activeAgentName}
        isProcessing={agentActivity.isProcessing}
      />
    </div>
  )
}
