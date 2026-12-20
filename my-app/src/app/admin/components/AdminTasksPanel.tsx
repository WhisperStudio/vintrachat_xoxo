'use client'

import LoadingAnimation from '@/components/LoadingAnimation'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { FiArrowLeft, FiClock, FiFilter, FiMessageSquare, FiPlus, FiSettings, FiTag, FiUser } from 'react-icons/fi'
import AdminDropdown from './AdminDropdown'
import { useAuth } from '@/context/AuthContext'
import {
  addSupportTaskComment,
  replyToVisitorTask,
  createSupportTask,
  deleteSupportTask,
  getSupportChats,
  getSupportTaskCategories,
  getSupportTasks,
  saveSupportTaskCategories,
  updateSupportTask,
} from '@/lib/chat.service'
import { adminTasksI18n, adminChatsI18n, useVintraLanguage } from '@/lib/i18n'
import type {
  SupportChatMessage,
  SupportChatSession,
  SupportTask,
  SupportTaskCategory,
  SupportTaskPriority,
  SupportTaskStatus,
} from '@/types/database'
import './admin-components.css'

const taskPriorityOrder: SupportTaskPriority[] = ['critical', 'high', 'medium', 'low']

const taskPriorityAccents: Record<
  SupportTaskPriority,
  { color: string; soft: string }
> = {
  critical: { color: 'rgba(239, 68, 68, 1)', soft: 'rgba(239, 68, 68, 0.12)' },
  high: { color: 'rgba(249, 115, 22, 1)', soft: 'rgba(249, 115, 22, 0.12)' },
  medium: { color: 'rgba(59, 130, 246, 1)', soft: 'rgba(59, 130, 246, 0.12)' },
  low: { color: 'rgba(16, 185, 129, 1)', soft: 'rgba(16, 185, 129, 0.12)' },
}

const categoryAccentPalette = [
  { color: 'rgba(59, 130, 246, 1)', soft: 'rgba(59, 130, 246, 0.12)' },
  { color: 'rgba(16, 185, 129, 1)', soft: 'rgba(16, 185, 129, 0.12)' },
  { color: 'rgba(249, 115, 22, 1)', soft: 'rgba(249, 115, 22, 0.12)' },
  { color: 'rgba(236, 72, 153, 1)', soft: 'rgba(236, 72, 153, 0.12)' },
  { color: 'rgba(139, 92, 246, 1)', soft: 'rgba(139, 92, 246, 0.12)' },
  { color: 'rgba(14, 165, 233, 1)', soft: 'rgba(14, 165, 233, 0.12)' },
]

function accentForKey(value: string) {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0
  }
  return categoryAccentPalette[hash % categoryAccentPalette.length]
}

function speakerLabel(role: SupportChatMessage['role'], language: 'no' | 'en') {
  const chatText = adminChatsI18n[language]
  switch (role) {
    case 'assistant':
      return chatText.speakers.ai
    case 'support':
      return chatText.speakers.support
    case 'system':
      return chatText.speakers.system
    default:
      return chatText.speakers.visitor
  }
}

function formatDate(value?: Date) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

function formatMessageTime(value?: Date) {
  if (!value) return ''
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function getInitials(label: string) {
  const clean = label.trim()
  if (!clean) return '??'
  const parts = clean.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase()
}

function VisitorReplies({ task, no, refresh }: { task: SupportTask; no: boolean; refresh: () => Promise<void> }) {
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(false)
  const send = async () => {
    if (!message.trim() || sending) return
    setSending(true)
    setError(false)
    try {
      await replyToVisitorTask(task.businessId, task.id, message)
      setMessage('')
      await refresh().catch(() => {}) // The panel also refreshes periodically.
    } catch {
      setError(true)
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="adminTaskFold">
      <div className="adminTaskFoldBody">
        <strong>{no ? 'Samtale med kunden' : 'Customer conversation'} #{task.id.slice(-8).toUpperCase()}</strong>
        {task.publicReplies?.map(reply => (
          <article key={reply.id} className="adminTaskCommentItem">
            <div>
              <strong>{reply.role === 'visitor' ? task.visitorName : no ? 'Kundeservice' : 'Support'}</strong>
              <span>{formatDate(reply.createdAt)}</span>
            </div>
            <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{reply.text}</p>
          </article>
        ))}
        {task.status !== 'done' && <div className="adminTaskCommentComposer">
          <textarea value={message} rows={3} maxLength={5000} disabled={sending}
            onChange={event => setMessage(event.target.value)}
            aria-label={no ? 'Svar til kunden' : 'Reply to customer'}
            placeholder={no ? 'Kunden ser svaret under Forespørsler i chatten.' : 'Your reply appears in the customer’s Tickets tab.'} />
          <button type="button" className="primaryBtn adminSendButton" onClick={send} disabled={sending || !message.trim()}>
            {sending ? '…' : no ? 'Send til kunden' : 'Send to customer'}
          </button>
        </div>}
        {error && <p role="alert">{no ? 'Kunne ikke sende svaret. Prøv igjen.' : 'Could not send your reply. Please try again.'}</p>}
      </div>
    </section>
  )
}

export default function AdminTasksPanel({ selectedWidgetKey = '', initialTaskId }: { selectedWidgetKey?: string; initialTaskId?: string }) {
  const { dbUser, business } = useAuth()
  const { language } = useVintraLanguage()
  const text = adminTasksI18n[language]
  const no = language === 'no'
  const taskPriorityLabels: Record<SupportTaskPriority, string> = no
    ? { low: 'Lav', medium: 'Middels', high: 'Høy', critical: 'Kritisk' }
    : { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' }
  const taskStatusLabels: Record<SupportTaskStatus, string> = no
    ? { backlog: 'Backlog', open: 'Venter arbeid', 'in-progress': 'Under arbeid', review: 'Venter vurdering', done: 'Ferdig utført', blocked: 'Blokkert' }
    : { backlog: 'Backlog', open: 'Awaiting work', 'in-progress': 'In progress', review: 'Awaiting review', done: 'Done', blocked: 'Blocked' }

  const humanSupportEnabled = business?.chatAssistantConfig?.humanSupportEnabled !== false
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [tasks, setTasks] = useState<SupportTask[]>([])
  const [chats, setChats] = useState<SupportChatSession[]>([])
  const [categories, setCategories] = useState<SupportTaskCategory[]>([])
  const [savingCategories, setSavingCategories] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [taskCreatorOpen, setTaskCreatorOpen] = useState(false)
  const [categoryEditorOpen, setCategoryEditorOpen] = useState(false)
  const [creatorBusy, setCreatorBusy] = useState(false)
  const [commentSaving, setCommentSaving] = useState(false)
  const [taskDeleteBusy, setTaskDeleteBusy] = useState(false)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(initialTaskId || null)
  const [commentText, setCommentText] = useState('')
  const [filters, setFilters] = useState<{
    status: SupportTaskStatus | 'all'
    priority: SupportTaskPriority | 'all'
    categoryId: string | 'all'
    sortBy: 'newest' | 'oldest'
  }>({
    status: 'all',
    priority: 'all',
    categoryId: 'all',
    sortBy: 'newest',
  })
  const [creatorDraft, setCreatorDraft] = useState({
    title: '',
    description: '',
    categoryId: 'general',
    priority: 'medium' as SupportTaskPriority,
    status: 'open' as SupportTaskStatus,
  })

  const detailScrollRef = useRef<HTMLDivElement | null>(null)
  const historyScrollRef = useRef<HTMLDivElement | null>(null)

  const categoriesById = useMemo(
    () => new Map(categories.map((category) => [category.id, category] as const)),
    [categories]
  )

  const selectedTask = useMemo(
    () => tasks.find((task) => task.id === selectedTaskId) || null,
    [selectedTaskId, tasks]
  )

  const selectedChat = useMemo(() => {
    if (!selectedTask) return null
    return (
      chats.find((chat) => chat.id === selectedTask.chatId || chat.sessionId === selectedTask.sessionId) ||
      null
    )
  }, [chats, selectedTask])

  const taskChatMessages = selectedTask?.chatMessages?.length
    ? selectedTask.chatMessages
    : selectedChat?.messages || []

  const categoryOptions = useMemo(
    () =>
      categories.map((category) => ({
        value: category.id,
        label: category.name,
        description: category.default ? (no ? 'Standardkategori' : 'Default category') : (no ? 'Egen kategori' : 'Custom category'),
        accent: accentForKey(category.id).color,
        accentSoft: accentForKey(category.id).soft,
      })),
    [categories, no]
  )

  const filteredTasks = useMemo(() => {
    const nextTasks = tasks.filter((task) => {
      if (selectedWidgetKey && task.widgetKey !== selectedWidgetKey) return false
      if (filters.status !== 'all' && task.status !== filters.status) return false
      if (filters.priority !== 'all' && task.priority !== filters.priority) return false
      if (filters.categoryId !== 'all' && task.categoryId !== filters.categoryId) return false
      return true
    })

    return nextTasks.sort((a, b) => {
      const aTime = new Date(a.updatedAt || a.createdAt).getTime()
      const bTime = new Date(b.updatedAt || b.createdAt).getTime()
      return filters.sortBy === 'newest' ? bTime - aTime : aTime - bTime
    })
  }, [filters.categoryId, filters.priority, filters.sortBy, filters.status, tasks, selectedWidgetKey])

  useEffect(() => {
    let mounted = true

    async function load() {
      if (document.hidden) return
      if (!dbUser?.businessId) return

      try {
        const [nextCategories, nextTasks, nextChats] = await Promise.all([
          business?.supportTaskCategories?.length
            ? Promise.resolve(business.supportTaskCategories)
            : getSupportTaskCategories(dbUser.businessId),
          getSupportTasks(dbUser.businessId),
          getSupportChats(dbUser.businessId),
        ])

        if (!mounted) return

        setCategories(nextCategories ?? [])
        setTasks(nextTasks)
        setChats(nextChats)
        setSelectedTaskId((prev) => {
          if (!prev) return null
          return nextTasks.some((task) => task.id === prev) ? prev : null
        })
        setCreatorDraft((prev) => ({
          ...prev,
          categoryId: prev.categoryId || nextCategories[0]?.id || 'general',
        }))
        setLoadError(false)
      } catch {
        if (mounted) setLoadError(true)
      } finally {
        if (mounted) setLoading(false)
      }
    }

    void load()

    const interval = window.setInterval(() => {
      void load()
    }, 15000)

    return () => {
      mounted = false
      window.clearInterval(interval)
    }
  }, [business?.supportTaskCategories, dbUser?.businessId, reloadKey])

  useLayoutEffect(() => {
    const el = detailScrollRef.current
    if (!el) return
    el.scrollTop = 0
  }, [selectedTask?.id])

  useLayoutEffect(() => {
    const el = historyScrollRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [selectedChat?.id, selectedChat?.messages.length])

  useEffect(() => {
    setTaskCreatorOpen(false)
    setCategoryEditorOpen(false)
    setCommentText('')
  }, [selectedTask?.id])

  const refresh = async () => {
    if (!dbUser?.businessId) return
    const [nextCategories, nextTasks, nextChats] = await Promise.all([
      getSupportTaskCategories(dbUser.businessId),
      getSupportTasks(dbUser.businessId),
      getSupportChats(dbUser.businessId),
    ])
    setCategories(nextCategories)
    setTasks(nextTasks)
    setChats(nextChats)
    setSelectedTaskId((prev) => {
      if (!prev) return null
      return nextTasks.some((task) => task.id === prev) ? prev : null
    })
  }

  const addCategory = async () => {
    if (!dbUser?.businessId) return
    const trimmed = newCategoryName.trim()
    if (!trimmed) return

    setSavingCategories(true)
    try {
      const nextCategories = [
        ...categories,
        {
          id: trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          name: trimmed,
          default: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]

      await saveSupportTaskCategories(
        dbUser.businessId,
        nextCategories.map((category) => ({
          id: category.id,
          name: category.name,
          default: category.default,
        }))
      )
      setNewCategoryName('')
      await refresh()
    } finally {
      setSavingCategories(false)
    }
  }

  const removeCategory = async (categoryId: string) => {
    if (!dbUser?.businessId) return

    setSavingCategories(true)
    try {
      const nextCategories = categories.filter((category) => category.id !== categoryId)
      await saveSupportTaskCategories(
        dbUser.businessId,
        nextCategories.map((category) => ({
          id: category.id,
          name: category.name,
          default: category.default,
        }))
      )
      await refresh()
    } finally {
      setSavingCategories(false)
    }
  }

  const saveTask = async () => {
    if (!dbUser?.businessId) return
    const category = categoriesById.get(creatorDraft.categoryId) || categories[0]
    if (!category) return

    setCreatorBusy(true)
    try {
      await createSupportTask(dbUser.businessId, {
        widgetKey: selectedWidgetKey || business?.activeChatWidgetKey || business?.chatWidgetKey || undefined,
        title: creatorDraft.title,
        description: creatorDraft.description,
        categoryId: category.id,
        categoryName: category.name,
        priority: creatorDraft.priority,
        status: creatorDraft.status,
        createdBy: dbUser.id,
      })
      setCreatorDraft({
        title: '',
        description: '',
        categoryId: categories[0]?.id || 'general',
        priority: 'medium',
        status: 'open',
      })
      setTaskCreatorOpen(false)
      await refresh()
    } finally {
      setCreatorBusy(false)
    }
  }

  const updateTaskField = async (
    taskId: string,
    field: 'priority' | 'status' | 'categoryId',
    value: SupportTaskPriority | SupportTaskStatus | string
  ) => {
    if (!dbUser?.businessId) return
    const targetCategory =
      field === 'categoryId' ? categoriesById.get(String(value)) || categories[0] : undefined

    await updateSupportTask(dbUser.businessId, taskId, {
      [field]: value,
      ...(targetCategory
        ? {
            categoryName: targetCategory.name,
          }
        : {}),
    } as Partial<{
      priority: SupportTaskPriority
      status: SupportTaskStatus
      categoryId: string
      categoryName: string
    }>)
    await refresh()
  }

  const addComment = async () => {
    if (!dbUser?.businessId || !selectedTask || !commentText.trim()) return

    setCommentSaving(true)
    try {
      await addSupportTaskComment(dbUser.businessId, selectedTask.id, {
        text: commentText,
        createdBy: dbUser.id,
        createdByName: dbUser.displayName || dbUser.email || 'Support',
      })
      setCommentText('')
      await refresh()
    } finally {
      setCommentSaving(false)
    }
  }

  const removeTask = async () => {
    if (!dbUser?.businessId || !selectedTask) return

    const confirmed = window.confirm(`Delete "${selectedTask.title}" permanently?`)
    if (!confirmed) return

    setTaskDeleteBusy(true)

    try {
      await deleteSupportTask(dbUser.businessId, selectedTask.id)
      setTasks((prev) => prev.filter((task) => task.id !== selectedTask.id))
      setSelectedTaskId(null)
      setCommentText('')
    } finally {
      setTaskDeleteBusy(false)
    }
  }

  const backLabel = language === 'no' ? 'Tilbake til oppgaver' : 'Back to tasks'

  if (loading) {
    return (
      <div className="infoCard adminDataCard">
        <h1>{text.title}</h1>
        <LoadingAnimation label={text.loading} />
      </div>
    )
  }

  return (
    <div className="infoCard adminDataCard adminTasksPanel">
      <div className="adminSectionHeader adminTasksHeader">
        <div>
          <h1>{text.title}</h1>
          <p>{text.body}</p>
          {!humanSupportEnabled ? (
            <p className="adminDataHint">
              {text.humanSupportOff}
            </p>
          ) : null}
        </div>

        <div className="adminTasksHeaderActions">
          <button
            type="button"
            className="secondaryBtn adminToolBtn"
            onClick={() => setCategoryEditorOpen((prev) => !prev)}
          >
            <FiSettings />
            {text.categories}
          </button>
          <button
            type="button"
            className="primaryBtn adminToolBtn"
            onClick={() => setTaskCreatorOpen((prev) => !prev)}
          >
            <FiPlus />
            {taskCreatorOpen ? text.closeTaskForm : text.newTask}
          </button>
          <button
            type="button"
            className="secondaryBtn adminToolBtn"
            onClick={() =>
              setFilters({
                status: 'all',
                priority: 'all',
                categoryId: 'all',
                sortBy: 'newest',
              })
            }
          >
            {no ? 'Nullstill filtre' : 'Reset filters'}
          </button>
        </div>
      </div>

      {loadError ? (
        <div className="adminTaskLoadError" role="alert">
          <p>{no
            ? 'Kunne ikke hente oppgavene. Listen kan være utdatert. Prøv igjen.'
            : 'Could not load tasks. The list may be out of date. Please try again.'}</p>
          <button type="button" className="secondaryBtn" onClick={() => setReloadKey((key) => key + 1)}>
            {no ? 'Prøv igjen' : 'Try again'}
          </button>
        </div>
      ) : null}

      <div className="adminTaskStatusTabs" role="group" aria-label={text.status}>
        {(['all', 'backlog', 'open', 'in-progress', 'review', 'done', 'blocked'] as const).map(status => <button type="button" key={status} aria-pressed={filters.status === status} onClick={() => setFilters(prev => ({ ...prev, status }))}>{status === 'all' ? text.allStatuses : taskStatusLabels[status]} <span>{tasks.filter(task => (!selectedWidgetKey || task.widgetKey === selectedWidgetKey) && (status === 'all' || task.status === status)).length}</span></button>)}
      </div>
      <div className="adminTaskFilterBar">
        <label className="adminTaskFilter">
          <span>
            <FiFilter /> {text.status}
          </span>
          <AdminDropdown
            value={filters.status}
            placeholder={text.allStatuses}
            options={[
              { value: 'all', label: text.allStatuses },
              ...Object.entries(taskStatusLabels).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
            onChange={(nextValue) =>
              setFilters((prev) => ({
                ...prev,
                status: nextValue as SupportTaskStatus | 'all',
              }))
            }
          />
        </label>

        <label className="adminTaskFilter">
          <span>
            <FiFilter /> {text.priority}
          </span>
          <AdminDropdown
            value={filters.priority}
            placeholder={text.allPriorities}
            options={[
              { value: 'all', label: text.allPriorities },
              ...taskPriorityOrder.map((value) => ({
                value,
                label: taskPriorityLabels[value],
                accent: taskPriorityAccents[value].color,
                accentSoft: taskPriorityAccents[value].soft,
              })),
            ]}
            onChange={(nextValue) =>
              setFilters((prev) => ({
                ...prev,
                priority: nextValue as SupportTaskPriority | 'all',
              }))
            }
          />
        </label>

        <label className="adminTaskFilter">
          <span>
            <FiFilter /> {text.category}
          </span>
          <AdminDropdown
            value={filters.categoryId}
            placeholder={text.allCategories}
            options={[
              { value: 'all', label: text.allCategories },
              ...categoryOptions,
            ]}
            onChange={(nextValue) =>
              setFilters((prev) => ({
                ...prev,
                categoryId: nextValue,
              }))
            }
          />
        </label>

        <label className="adminTaskFilter">
          <span>
            <FiClock /> {no ? 'Sorter etter' : 'Sort by'}
          </span>
          <AdminDropdown
            value={filters.sortBy}
            placeholder={text.newestFirst}
            options={[
              { value: 'newest', label: text.newestFirst },
              { value: 'oldest', label: no ? 'Eldste først' : 'Oldest first' },
            ]}
            onChange={(nextValue) =>
              setFilters((prev) => ({
                ...prev,
                sortBy: nextValue as 'newest' | 'oldest',
              }))
            }
            />
        </label>
      </div>

      {taskCreatorOpen ? (
        <div className="adminTaskComposer">
          <div className="adminTaskComposerGrid">
            <label className="adminTaskField adminTaskFieldFull">
                <span>{text.taskTitle}</span>
              <input
                type="text"
                value={creatorDraft.title}
                onChange={(event) =>
                  setCreatorDraft((prev) => ({ ...prev, title: event.target.value }))
                }
                placeholder={text.taskTitlePlaceholder}
              />
            </label>

            <label className="adminTaskField adminTaskFieldFull">
                <span>{text.description}</span>
              <textarea
                value={creatorDraft.description}
                onChange={(event) =>
                  setCreatorDraft((prev) => ({ ...prev, description: event.target.value }))
                }
                rows={4}
                placeholder={text.descriptionPlaceholder}
              />
            </label>

            <label className="adminTaskField">
              <span>{text.category}</span>
              <AdminDropdown
                value={creatorDraft.categoryId}
                options={categoryOptions}
                onChange={(nextValue) =>
                  setCreatorDraft((prev) => ({ ...prev, categoryId: nextValue }))
                }
              />
            </label>

            <label className="adminTaskField">
              <span>{text.priority}</span>
              <AdminDropdown
                value={creatorDraft.priority}
                options={taskPriorityOrder.map((value) => ({
                  value,
                  label: `${taskPriorityLabels[value]} ${no ? 'prioritet' : 'priority'}`,
                  accent: taskPriorityAccents[value].color,
                  accentSoft: taskPriorityAccents[value].soft,
                }))}
                onChange={(nextValue) =>
                  setCreatorDraft((prev) => ({
                    ...prev,
                    priority: nextValue as SupportTaskPriority,
                  }))
                }
              />
            </label>

            <label className="adminTaskField">
              <span>{text.status}</span>
              <AdminDropdown
                value={creatorDraft.status}
                options={Object.entries(taskStatusLabels).map(([value, label]) => ({
                  value,
                  label,
                }))}
                onChange={(nextValue) =>
                  setCreatorDraft((prev) => ({
                    ...prev,
                    status: nextValue as SupportTaskStatus,
                  }))
                }
              />
            </label>
          </div>

          <div className="adminTaskComposerActions">
            <button type="button" className="secondaryBtn" onClick={() => setTaskCreatorOpen(false)}>
              {text.cancel}
            </button>
            <button
              type="button"
              className="primaryBtn"
              onClick={saveTask}
              disabled={
                creatorBusy ||
                !creatorDraft.title.trim() ||
                !creatorDraft.description.trim() ||
                !categories.length
              }
            >
              {creatorBusy ? text.saving : text.saveTask}
            </button>
          </div>
        </div>
      ) : null}

      {categoryEditorOpen ? (
        <section className="adminCategoryPanel">
          <div className="adminSectionHeader compact">
            <div>
              <h2>{text.categories}</h2>
              <p>{text.categoriesBody}</p>
            </div>
          </div>

          <div className="adminCategoryAddRow">
            <input
              type="text"
              value={newCategoryName}
              onChange={(event) => setNewCategoryName(event.target.value)}
              placeholder={text.addCategoryPlaceholder}
            />
            <button
              type="button"
              className="secondaryBtn"
              onClick={addCategory}
              disabled={savingCategories}
            >
              {text.add}
            </button>
          </div>

          <div className="adminCategoryPills">
            {categories.map((category) => (
              <div key={category.id} className="adminCategoryPill">
                <div>
                  <strong>{category.name}</strong>
                  {category.default ? <span>{text.default}</span> : <span>{text.custom}</span>}
                </div>
                <button
                  type="button"
                  className="ghostBtn"
                  onClick={() => removeCategory(category.id)}
                  disabled={savingCategories}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className={`adminTasksWorkspace ${selectedTask ? 'adminTasksWorkspaceOpen' : 'adminTasksWorkspaceListOnly'}`}>
        {!selectedTask ? (
          <section className="adminTaskList">
            {filteredTasks.length === 0 ? (loadError ? null : (
              <p>
                {humanSupportEnabled
                  ? text.emptyFiltered
                  : text.humanSupportOff}
              </p>
            )) : (
              filteredTasks.map((task) => {
                const isSelected = task.id === selectedTaskId

                return (
                  <button
                    key={task.id}
                    type="button"
                    className={`adminTaskCard adminTaskCardButton adminTaskCardStatus-${task.status} adminTaskCardPriority-${task.priority} ${isSelected ? 'adminTaskCardActive' : ''}`}
                    onClick={() => setSelectedTaskId(task.id)}
                  >
                    <div className="adminTaskCardTop">
                      <div>
                        <h3>{task.title}</h3>
                        <p className="adminTaskCardMetaLine">
                          <FiUser />
                          <span>{task.visitorName || text.unnamedVisitor}</span>
                        </p>
                      </div>
                      <div className="adminTaskMeta">
                        <span className={`taskPriority taskPriority-${task.priority}`}>
                          {taskPriorityLabels[task.priority]} {no ? 'prioritet' : 'priority'}
                        </span>
                      </div>
                    </div>

                    <div className="adminTaskCardChips">
                      <span className={`taskStatus taskStatus-${task.status}`}>
                        {taskStatusLabels[task.status]}
                      </span>
                      <span className="taskCategoryChip">{task.categoryName}</span>
                      {task.createdBy === 'widget' && <span className="taskCategoryChip">#{task.id.slice(-8).toUpperCase()}</span>}
                    </div>

                    <p className="adminTaskCardPreview">{task.description}</p>
                    <div className="adminTaskCardFooter">
                      <span>{formatDate(task.updatedAt || task.createdAt)}</span>
                      <span>{task.comments?.length || 0} {text.notes}</span>
                    </div>
                  </button>
                )
              })
            )}
          </section>
        ) : null}

        {selectedTask ? (
          <section
            className={`adminTaskDetail adminTaskDetailStatus-${selectedTask.status}`}
            ref={detailScrollRef}
          >
            <div className="adminTaskDetailLayout">
              <aside className="adminTaskDetailSidebar">
                <button
                  type="button"
                  className="adminChatsBackButton"
                  onClick={() => setSelectedTaskId(null)}
                  aria-label={backLabel}
                >
                  <FiArrowLeft />
                </button>

                <div className="adminTaskDetailCustomer">
                  <span className="adminChatsAvatar" aria-hidden="true">
                    {getInitials(selectedTask.visitorName || text.unnamedVisitor)}
                  </span>
                  <div>
                    <strong>{selectedTask.visitorName || text.unnamedVisitor}</strong>
                    {selectedTask.visitorEmail && <span>{selectedTask.visitorEmail}</span>}
                    {selectedTask.visitorPhone && <span>{selectedTask.visitorPhone}</span>}
                    <p>{selectedTask.categoryName}</p>
                  </div>
                </div>

                <div className="adminTaskDetailMeta adminTaskDetailMetaSidebar">
                  <div>
                    <span>
                      <FiClock /> {no ? 'Opprettet' : 'Created'}
                    </span>
                    <strong>{formatDate(selectedTask.createdAt)}</strong>
                  </div>
                  <div>
                    <span>
                      <FiUser /> {text.visitor}
                    </span>
                    <strong>{selectedTask.visitorName || text.unnamedVisitor}</strong>
                  </div>
                  <div>
                    <span>
                      <FiTag /> {text.category}
                    </span>
                    <strong>{selectedTask.categoryName}</strong>
                  </div>
                </div>

                <div className="adminTaskDetailBadges adminTaskDetailBadgesSidebar">
                  <span className={`taskPriority taskPriority-${selectedTask.priority}`}>
                    {taskPriorityLabels[selectedTask.priority]} {no ? 'prioritet' : 'priority'}
                  </span>
                  <span className={`taskStatus taskStatus-${selectedTask.status}`}>
                    {taskStatusLabels[selectedTask.status]}
                  </span>
                </div>

                <div className="adminTaskDetailControls adminTaskDetailControlsSidebar">
                  <label className="adminTaskFilter">
                    <span>{text.priority}</span>
                    <AdminDropdown
                      value={selectedTask.priority}
                      options={taskPriorityOrder.map((value) => ({
                        value,
                        label: taskPriorityLabels[value],
                        accent: taskPriorityAccents[value].color,
                        accentSoft: taskPriorityAccents[value].soft,
                      }))}
                      onChange={(nextValue) =>
                        void updateTaskField(
                          selectedTask.id,
                          'priority',
                          nextValue as SupportTaskPriority
                        )
                      }
                    />
                  </label>

                  <label className="adminTaskFilter">
                    <span>{text.status}</span>
                    <AdminDropdown
                      value={selectedTask.status}
                      options={Object.entries(taskStatusLabels).map(([value, label]) => ({
                        value,
                        label,
                      }))}
                      onChange={(nextValue) =>
                        void updateTaskField(
                          selectedTask.id,
                          'status',
                          nextValue as SupportTaskStatus
                        )
                      }
                    />
                  </label>

                  <label className="adminTaskFilter">
                    <span>{text.category}</span>
                    <AdminDropdown
                      value={selectedTask.categoryId}
                      options={categoryOptions}
                      onChange={(nextValue) =>
                        void updateTaskField(selectedTask.id, 'categoryId', nextValue)
                      }
                    />
                  </label>
                </div>
              </aside>

              <div className="adminTaskDetailMain">
                <div className="adminTaskDetailHeader">
                  <div>
                    <h2>{selectedTask.title}</h2>
                    <p className="adminTaskDetailNote" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{selectedTask.description}</p>
                  </div>
                  <div className="adminTaskDetailHeaderActions">
                    <button
                      type="button"
                      className="dangerBtn"
                      onClick={() => void removeTask()}
                      disabled={taskDeleteBusy}
                    >
                      {taskDeleteBusy ? (no ? 'Sletter …' : 'Deleting …') : (no ? 'Slett oppgave' : 'Delete task')}
                    </button>
                  </div>
                </div>

                {selectedTask.createdBy === 'widget' && <VisitorReplies key={selectedTask.id} task={selectedTask} no={no} refresh={refresh} />}

                <details className="adminTaskFold">
                  <summary>
                    <span>
                      <FiMessageSquare /> {text.chatSnapshot}
                    </span>
                    <span>{taskChatMessages.length ? `${taskChatMessages.length} ${text.messages}` : text.noSavedChatSnapshot}</span>
                  </summary>
                  <div className="adminTaskFoldBody">
                    {taskChatMessages.length ? (
                      <div className="adminTaskHistoryList" ref={historyScrollRef}>
                        {taskChatMessages.map((message) => (
                          <article
                            key={message.id}
                            className={`adminTaskHistoryItem adminTaskHistoryItem-${message.role}`}
                          >
                            <strong>{speakerLabel(message.role, language)}</strong>
                            <p>{message.text}</p>
                            <span>{formatMessageTime(message.createdAt)}</span>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <p className="adminTaskEmptyState">{text.noSavedChatSnapshot}</p>
                    )}
                  </div>
                </details>

                <details className="adminTaskFold">
                  <summary>
                    <span>{no ? 'Interne notater' : 'Internal notes'}</span>
                    <span>{selectedTask.comments?.length || 0} {text.notes}</span>
                  </summary>
                  <div className="adminTaskFoldBody">
                    <div className="adminTaskCommentsList">
                    {selectedTask.comments?.length ? (
                      selectedTask.comments.map((comment) => (
                        <article key={comment.id} className="adminTaskCommentItem">
                          <div>
                            <strong>{comment.createdByName || text.support}</strong>
                            <span>{new Date(comment.createdAt).toLocaleString()}</span>
                          </div>
                          <p>{comment.text}</p>
                        </article>
                      ))
                      ) : (
                        <p className="adminTaskEmptyState">{text.noComments}</p>
                      )}
                    </div>

                    <div className="adminTaskCommentComposer">
                      <textarea
                        value={commentText}
                        onChange={(event) => setCommentText(event.target.value)}
                        placeholder={text.commentPlaceholder}
                        rows={3}
                      />
                      <button
                        type="button"
                        className="primaryBtn adminSendButton"
                        onClick={addComment}
                        disabled={commentSaving || !commentText.trim()}
                      >
                        <span>{commentSaving ? text.savingComment : text.addComment}</span>
                        <FiPlus />
                      </button>
                    </div>
                  </div>
                </details>
              </div>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  )
}
