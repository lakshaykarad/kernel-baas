import React, { useEffect, useState } from "react";
import { api } from "../lib/api";

interface Project {
  id: string;
  name: string;
}

interface ProjectUser {
  id: string;
  email: string;
  phone?: string | null;
  createdAt: string;
}

interface HealthState {
  status: string;
  checks: { postgres: string; redis: string; kafka: string };
}

interface LogEntry {
  id: string;
  time: string;
  action: string;
  status: number;
  detail: string;
}

export default function NotificationConsole({ project }: { project: Project }) {
  const [health, setHealth] = useState<HealthState | null>(null);
  const [users, setUsers] = useState<ProjectUser[]>([]);
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [userError, setUserError] = useState("");

  // Dispatch form state
  const [mode, setMode] = useState<"SINGLE" | "BLAST">("SINGLE");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [channel, setChannel] = useState<"EMAIL" | "IN_APP">("EMAIL");
  const [priority, setPriority] = useState<"HIGH" | "BULK">("HIGH");
  const [title, setTitle] = useState("Verification Code");
  const [body, setBody] = useState("Your Kernel OTP code is 482910.");
  const [sending, setSending] = useState(false);

  // Live API response log
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const pushLog = (action: string, status: number, detail: string) => {
    setLogs((prev) => [
      {
        id: crypto.randomUUID(),
        time: new Date().toLocaleTimeString(),
        action,
        status,
        detail,
      },
      ...prev.slice(0, 14),
    ]);
  };

  const fetchHealth = async () => {
    try {
      const res = await api.get("/health");
      setHealth(res.data);
    } catch (err: any) {
      if (err.response?.data?.checks) {
        setHealth(err.response.data);
      } else {
        setHealth({
          status: "down",
          checks: { postgres: "down", redis: "down", kafka: "down" },
        });
      }
    }
  };

  const fetchUsers = async () => {
    try {
      const res = await api.get(`/projects/${project.id}/users`);
      const fetched: ProjectUser[] = res.data.users || [];
      setUsers(fetched);
      if (fetched.length > 0 && !fetched.some((u) => u.id === selectedUserId)) {
        setSelectedUserId(fetched[0].id);
      }
    } catch (err) {
      console.error("Failed to fetch project users", err);
    }
  };

  useEffect(() => {
    fetchHealth();
    fetchUsers();
  }, [project.id]);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError("");
    try {
      const res = await api.post(`/projects/${project.id}/users`, {
        email: newEmail,
        phone: newPhone || undefined,
      });
      setNewEmail("");
      setNewPhone("");
      pushLog("USER ADD", 201, `Created ${res.data.user.email}`);
      fetchUsers();
    } catch (err: any) {
      const msg = err.response?.data?.error || "Failed to add user";
      setUserError(msg);
      pushLog("USER ADD", err.response?.status || 500, msg);
    }
  };

  const handleDeleteUser = async (user: ProjectUser) => {
    try {
      await api.delete(`/projects/${project.id}/users/${user.id}`);
      pushLog("USER DEL", 200, `Deleted ${user.email}`);
      fetchUsers();
    } catch (err: any) {
      pushLog(
        "USER DEL",
        err.response?.status || 500,
        err.response?.data?.error || "Failed to delete user"
      );
    }
  };

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      if (mode === "SINGLE") {
        const res = await api.post("/v1/notifications/send", {
          projectId: project.id,
          userId: selectedUserId,
          channel,
          priority,
          title,
          body,
        });
        pushLog(
          `SEND ${channel}`,
          res.status,
          `Queued eventId=${res.data.eventId}`
        );
      } else {
        const res = await api.post("/v1/notifications/blast", {
          projectId: project.id,
          channel,
          title,
          body,
        });
        pushLog(
          `BLAST ${channel}`,
          res.status,
          `Accepted blastId=${res.data.blastId}`
        );
      }
    } catch (err: any) {
      const status = err.response?.status || 500;
      const data = err.response?.data;
      const retryNote = data?.retryAfterSec
        ? ` (Retry-After: ${data.retryAfterSec}s)`
        : "";
      pushLog(
        `${mode} ${channel}`,
        status,
        `${data?.error || "Request failed"}${retryNote}`
      );
    } finally {
      setSending(false);
    }
  };

  const statusTone = (status: number) => {
    if (status >= 200 && status < 300) return "text-emerald-400 border-emerald-900";
    if (status === 429) return "text-amber-400 border-amber-900";
    return "text-red-400 border-red-900";
  };

  return (
    <div className="border border-border bg-card">
      {/* Header + System Readiness Strip */}
      <div className="p-6 border-b border-border flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
            (01) — Active Module / {project.name}
          </p>
          <h2 className="text-xl font-medium tracking-tight mt-1">
            Notification Control Panel
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["postgres", "redis", "kafka"] as const).map((svc) => {
            const isUp = health?.checks?.[svc] === "up";
            return (
              <span
                key={svc}
                className="px-2.5 py-1 text-[11px] uppercase tracking-wider border border-border bg-background flex items-center gap-2"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isUp ? "bg-emerald-400" : "bg-red-500"
                  }`}
                />
                {svc}
              </span>
            );
          })}
          <button
            type="button"
            onClick={fetchHealth}
            className="px-3 py-1 text-[11px] uppercase tracking-wider border border-border hover:border-white transition-colors"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Main Split Grid: Users (Left) + Dispatch Console (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border">
        {/* (02) Project Users */}
        <div className="p-6">
          <div className="flex items-center justify-between mb-4">
            <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
              (02) — Project Users ({users.length})
            </p>
          </div>

          <form onSubmit={handleAddUser} className="space-y-2 mb-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="email"
                placeholder="user@domain.com"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                required
                className="px-3 py-2 bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-white"
              />
              <input
                type="text"
                placeholder="Phone (optional)"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="px-3 py-2 bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-white"
              />
            </div>
            {userError && <p className="text-xs text-red-400">{userError}</p>}
            <button
              type="submit"
              className="w-full py-2 text-xs uppercase tracking-widest font-medium bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
            >
              + Add User to DB
            </button>
          </form>

          <div className="divide-y divide-border border border-border max-h-72 overflow-y-auto">
            {users.length === 0 ? (
              <p className="p-4 text-xs text-muted-foreground">
                No users in this project yet. Add one above to test dispatch.
              </p>
            ) : (
              users.map((u) => (
                <div
                  key={u.id}
                  className={`p-3 flex items-center justify-between gap-2 text-sm cursor-pointer transition-colors ${
                    selectedUserId === u.id
                      ? "bg-secondary"
                      : "bg-background hover:bg-secondary/50"
                  }`}
                  onClick={() => setSelectedUserId(u.id)}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{u.email}</p>
                    <p className="text-[11px] text-muted-foreground font-mono truncate">
                      {u.id}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteUser(u);
                    }}
                    className="px-2.5 py-1 text-[11px] uppercase tracking-wider border border-border text-muted-foreground hover:text-red-400 hover:border-red-900 transition-colors shrink-0"
                  >
                    Delete
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* (03) Dispatch Console */}
        <div className="p-6">
          <div className="flex items-center justify-between mb-4">
            <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
              (03) — Dispatch Console
            </p>
            <div className="flex border border-border">
              {(["SINGLE", "BLAST"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setMode(tab)}
                  className={`px-3 py-1 text-[11px] uppercase tracking-wider transition-colors ${
                    mode === tab
                      ? "bg-primary text-primary-foreground font-medium"
                      : "bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab === "SINGLE" ? "Single Send" : "Bulk Blast"}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleDispatch} className="space-y-3">
            {mode === "SINGLE" && (
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-muted-foreground mb-1">
                  Target User
                </label>
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-background border border-border text-sm text-foreground focus:outline-none focus:border-white"
                >
                  {users.length === 0 && <option value="">No users available</option>}
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.email}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-muted-foreground mb-1">
                  Channel
                </label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as "EMAIL" | "IN_APP")}
                  className="w-full px-3 py-2 bg-background border border-border text-sm text-foreground focus:outline-none focus:border-white"
                >
                  <option value="EMAIL">EMAIL (SMTP)</option>
                  <option value="IN_APP">IN_APP (Inbox)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-muted-foreground mb-1">
                  Priority
                </label>
                <select
                  value={mode === "BLAST" ? "BULK" : priority}
                  disabled={mode === "BLAST"}
                  onChange={(e) => setPriority(e.target.value as "HIGH" | "BULK")}
                  className="w-full px-3 py-2 bg-background border border-border text-sm text-foreground disabled:opacity-50 focus:outline-none focus:border-white"
                >
                  <option value="HIGH">HIGH (Fail-Open)</option>
                  <option value="BULK">BULK (Fail-Closed)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted-foreground mb-1">
                Title / Subject
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 bg-background border border-border text-sm text-foreground focus:outline-none focus:border-white"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted-foreground mb-1">
                Message Body
              </label>
              <textarea
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                required
                className="w-full px-3 py-2 bg-background border border-border text-sm text-foreground focus:outline-none focus:border-white"
              />
            </div>

            <button
              type="submit"
              disabled={sending || (mode === "SINGLE" && !selectedUserId)}
              className="w-full py-2.5 text-xs uppercase tracking-widest font-medium bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40 transition-opacity"
            >
              {sending
                ? "Dispatching..."
                : mode === "SINGLE"
                ? `Send ${channel} Notification`
                : `Trigger ${channel} Blast (${users.length} Users)`}
            </button>
          </form>
        </div>
      </div>

      {/* (04) Live API Response Inspector */}
      <div className="p-6 border-t border-border bg-background">
        <div className="flex items-center justify-between mb-3">
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
            (04) — Live API Response Log (Verify Delivery & DLQ in Postgres / Mailpit)
          </p>
          {logs.length > 0 && (
            <button
              type="button"
              onClick={() => setLogs([])}
              className="text-[11px] uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              Clear
            </button>
          )}
        </div>

        {logs.length === 0 ? (
          <p className="text-xs font-mono text-muted-foreground">
            Waiting for actions. Click "Send" 4 times to test the Redis 429 guard.
          </p>
        ) : (
          <div className="space-y-1.5 font-mono text-xs max-h-48 overflow-y-auto">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center gap-3 py-1.5 px-2.5 border border-border bg-card"
              >
                <span className="text-muted-foreground shrink-0">{entry.time}</span>
                <span
                  className={`px-1.5 py-0.5 border text-[10px] shrink-0 ${statusTone(
                    entry.status
                  )}`}
                >
                  HTTP {entry.status}
                </span>
                <span className="text-foreground font-medium shrink-0">
                  {entry.action}
                </span>
                <span className="text-muted-foreground truncate">{entry.detail}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}