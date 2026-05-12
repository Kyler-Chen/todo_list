import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const STORAGE_KEY = 'todo-reminder.tasks'
const NOTICE_WINDOW = 60 * 1000
const MAX_IMAGE_SIZE = 2.5 * 1024 * 1024

const priorityMeta = {
  high: { label: '高', className: 'priority-high' },
  medium: { label: '中', className: 'priority-medium' },
  low: { label: '低', className: 'priority-low' },
}

const statusFilters = [
  { value: 'all', label: '全部' },
  { value: 'active', label: '未完成' },
  { value: 'done', label: '已完成' },
]

function createDefaultTime() {
  const date = new Date()
  date.setMinutes(date.getMinutes() + 30)
  date.setSeconds(0, 0)
  return toInputDateTime(date)
}

function toInputDateTime(date) {
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return offsetDate.toISOString().slice(0, 16)
}

function formatReminder(value) {
  if (!value) return '未设置提醒'

  const date = new Date(value)
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function getReminderState(task) {
  if (task.done || !task.remindAt) return 'normal'

  const diff = new Date(task.remindAt).getTime() - Date.now()
  if (diff < 0) return 'overdue'
  if (diff <= 30 * 60 * 1000) return 'soon'
  return 'normal'
}

function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => {
      resolve({
        name: file.name,
        type: file.type,
        dataUrl: reader.result,
      })
    }
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.readAsDataURL(file)
  })
}

function App() {
  const fileInputRef = useRef(null)
  const [tasks, setTasks] = useState(() => {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return []

    try {
      return JSON.parse(stored)
    } catch {
      return []
    }
  })
  const [form, setForm] = useState({
    title: '',
    note: '',
    remindAt: createDefaultTime(),
    priority: 'medium',
    image: null,
  })
  const [imageError, setImageError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [notificationStatus, setNotificationStatus] = useState(() => {
    if (!('Notification' in window)) return 'unsupported'
    return Notification.permission
  })

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks))
  }, [tasks])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTasks((currentTasks) =>
        currentTasks.map((task) => {
          if (
            task.done ||
            task.notified ||
            !task.remindAt ||
            !('Notification' in window) ||
            Notification.permission !== 'granted'
          ) {
            return task
          }

          const diff = new Date(task.remindAt).getTime() - Date.now()
          if (diff > NOTICE_WINDOW || diff < -NOTICE_WINDOW) return task

          new Notification('待办提醒', {
            body: task.title,
          })

          return { ...task, notified: true }
        }),
      )
    }, 15000)

    return () => window.clearInterval(timer)
  }, [])

  const stats = useMemo(() => {
    const done = tasks.filter((task) => task.done).length
    const overdue = tasks.filter((task) => getReminderState(task) === 'overdue')
      .length

    return {
      total: tasks.length,
      active: tasks.length - done,
      done,
      overdue,
    }
  }, [tasks])

  const visibleTasks = useMemo(() => {
    return tasks
      .filter((task) => {
        if (filter === 'active') return !task.done
        if (filter === 'done') return task.done
        return true
      })
      .filter((task) => {
        const keyword = query.trim().toLowerCase()
        if (!keyword) return true
        return `${task.title} ${task.note} ${task.image?.name ?? ''}`
          .toLowerCase()
          .includes(keyword)
      })
      .sort((a, b) => {
        if (a.done !== b.done) return Number(a.done) - Number(b.done)
        if (!a.remindAt) return 1
        if (!b.remindAt) return -1
        return new Date(a.remindAt).getTime() - new Date(b.remindAt).getTime()
      })
  }, [filter, query, tasks])

  function updateForm(event) {
    const { name, value } = event.target
    setForm((currentForm) => ({ ...currentForm, [name]: value }))
  }

  async function updateImage(event) {
    const [file] = event.target.files
    setImageError('')

    if (!file) return

    if (!file.type.startsWith('image/')) {
      setImageError('请选择图片文件')
      event.target.value = ''
      return
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setImageError('图片不能超过 2.5MB')
      event.target.value = ''
      return
    }

    try {
      const image = await readImageFile(file)
      setForm((currentForm) => ({ ...currentForm, image }))
    } catch {
      setImageError('图片读取失败，请换一张试试')
      event.target.value = ''
    }
  }

  function removeImage() {
    setForm((currentForm) => ({ ...currentForm, image: null }))
    setImageError('')
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  function addTask(event) {
    event.preventDefault()

    const title = form.title.trim()
    if (!title) return

    const task = {
      id: crypto.randomUUID(),
      title,
      note: form.note.trim(),
      remindAt: form.remindAt,
      priority: form.priority,
      image: form.image,
      done: false,
      notified: false,
      createdAt: new Date().toISOString(),
    }

    setTasks((currentTasks) => [task, ...currentTasks])
    setForm({
      title: '',
      note: '',
      remindAt: createDefaultTime(),
      priority: 'medium',
      image: null,
    })
    setImageError('')
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  function toggleTask(id) {
    setTasks((currentTasks) =>
      currentTasks.map((task) =>
        task.id === id ? { ...task, done: !task.done } : task,
      ),
    )
  }

  function deleteTask(id) {
    setTasks((currentTasks) => currentTasks.filter((task) => task.id !== id))
  }

  async function requestNotifications() {
    if (!('Notification' in window)) return

    const permission = await Notification.requestPermission()
    setNotificationStatus(permission)
  }

  return (
    <main className="app-shell">
      <section className="topbar" aria-label="待办事项概览">
        <div>
          <p className="eyebrow">Todo Reminder</p>
          <h1>待办事项提醒</h1>
        </div>
        <button
          type="button"
          className="notify-button"
          onClick={requestNotifications}
          disabled={notificationStatus === 'granted'}
        >
          <span aria-hidden="true">🔔</span>
          {notificationStatus === 'granted' ? '通知已开启' : '开启提醒通知'}
        </button>
      </section>

      <section className="dashboard" aria-label="任务统计">
        <article>
          <span>{stats.total}</span>
          <p>全部任务</p>
        </article>
        <article>
          <span>{stats.active}</span>
          <p>待处理</p>
        </article>
        <article>
          <span>{stats.done}</span>
          <p>已完成</p>
        </article>
        <article>
          <span>{stats.overdue}</span>
          <p>已逾期</p>
        </article>
      </section>

      <section className="workspace">
        <form className="task-form" onSubmit={addTask}>
          <h2>新建提醒</h2>
          <label>
            <span>任务名称</span>
            <input
              name="title"
              value={form.title}
              onChange={updateForm}
              placeholder="例如：18:00 前提交周报"
            />
          </label>
          <label>
            <span>备注</span>
            <textarea
              name="note"
              value={form.note}
              onChange={updateForm}
              placeholder="补充地点、资料或上下文"
              rows="4"
            />
          </label>
          <div className="image-field">
            <span className="field-label">配图</span>
            {form.image ? (
              <div className="image-preview">
                <img src={form.image.dataUrl} alt={form.image.name} />
                <div>
                  <strong>{form.image.name}</strong>
                  <button type="button" onClick={removeImage}>
                    移除图片
                  </button>
                </div>
              </div>
            ) : (
              <label className="image-uploader">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={updateImage}
                />
                <span aria-hidden="true">＋</span>
                <strong>添加配图</strong>
                <small>支持 JPG、PNG、WebP，单张不超过 2.5MB</small>
              </label>
            )}
            {imageError ? <p className="field-error">{imageError}</p> : null}
          </div>
          <div className="form-grid">
            <label>
              <span>提醒时间</span>
              <input
                type="datetime-local"
                name="remindAt"
                value={form.remindAt}
                onChange={updateForm}
              />
            </label>
            <label>
              <span>优先级</span>
              <select
                name="priority"
                value={form.priority}
                onChange={updateForm}
              >
                <option value="high">高优先级</option>
                <option value="medium">中优先级</option>
                <option value="low">低优先级</option>
              </select>
            </label>
          </div>
          <button type="submit" className="primary-button">
            添加待办
          </button>
        </form>

        <section className="task-panel" aria-label="待办列表">
          <div className="toolbar">
            <div className="search-field">
              <span aria-hidden="true">⌕</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索任务或备注"
              />
            </div>
            <div className="filter-tabs" role="tablist" aria-label="筛选任务">
              {statusFilters.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={filter === item.value ? 'active' : ''}
                  onClick={() => setFilter(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="task-list">
            {visibleTasks.length === 0 ? (
              <div className="empty-state">
                <strong>当前没有匹配的待办</strong>
                <p>添加一个任务，或者调整筛选条件。</p>
              </div>
            ) : (
              visibleTasks.map((task) => {
                const reminderState = getReminderState(task)
                const priority = priorityMeta[task.priority]

                return (
                  <article
                    className={`task-card ${task.done ? 'is-done' : ''}`}
                    key={task.id}
                  >
                    <button
                      type="button"
                      className="check-button"
                      aria-label={task.done ? '标记为未完成' : '标记为已完成'}
                      onClick={() => toggleTask(task.id)}
                    >
                      {task.done ? '✓' : ''}
                    </button>
                    <div className="task-content">
                      <div className="task-title-row">
                        <h3>{task.title}</h3>
                        <span className={`priority-chip ${priority.className}`}>
                          {priority.label}
                        </span>
                      </div>
                      {task.note ? <p>{task.note}</p> : null}
                      {task.image ? (
                        <img
                          className="task-image"
                          src={task.image.dataUrl}
                          alt={task.image.name}
                        />
                      ) : null}
                      <div className={`reminder-line ${reminderState}`}>
                        <span aria-hidden="true">⏱</span>
                        {formatReminder(task.remindAt)}
                        {reminderState === 'overdue' ? ' · 已逾期' : ''}
                        {reminderState === 'soon' ? ' · 即将到期' : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="delete-button"
                      aria-label="删除任务"
                      onClick={() => deleteTask(task.id)}
                    >
                      ×
                    </button>
                  </article>
                )
              })
            )}
          </div>
        </section>
      </section>
    </main>
  )
}

export default App
