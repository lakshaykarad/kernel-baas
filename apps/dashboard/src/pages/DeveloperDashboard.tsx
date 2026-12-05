import React, { useState, useEffect } from "react";
import { api } from "../lib/api";
import NotificationConsole from "../components/NotificationConsole";

interface Project {
  id: string;
  name: string;
  createdAt: string;
}

export default function DeveloperDashboard() {
  const [projectName, setProjectName] = useState("");
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [showNotifications, setShowNotifications] = useState(true);
  const [newApiKey, setNewApiKey] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const fetchMyProjects = async () => {
    try {
      const res = await api.get("/projects");
      const list: Project[] = res.data.projects || [];
      setProjects(list);
      if (list.length > 0 && !selectedProjectId) {
        setSelectedProjectId(list[0].id);
      }
    } catch (err) {
      console.error("Could not load projects", err);
    }
  };

  useEffect(() => {
    fetchMyProjects();
  }, []);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const res = await api.post("/projects", { name: projectName });
      setNewApiKey(res.data.apiKey);
      setProjectName("");
      await fetchMyProjects();
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to create project");
    }
  };

  const handleCopyKey = () => {
    navigator.clipboard.writeText(newApiKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const selectedProject = projects.find((p) => p.id === selectedProjectId) || null;

  return (
    <div className="max-w-5xl mx-auto px-6 py-12 space-y-10">
      {/* Page Title */}
      <div className="border-b border-border pb-6">
        <p className="text-[11px] uppercase tracking-[0.25em] text-muted-foreground">
          Kernel BaaS / Workspace
        </p>
        <h1 className="text-3xl font-medium tracking-tight mt-2">
          Developer Console
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Manage tenant projects, API keys, and active infrastructure modules.
        </p>
      </div>

      {/* New API Key Banner */}
      {newApiKey && (
        <div className="p-5 border border-white bg-card">
          <p className="text-xs uppercase tracking-widest text-foreground mb-2">
            API Key Generated — Copy Now (Shown Once)
          </p>
          <div className="flex gap-2 items-center">
            <code className="p-2.5 bg-background border border-border text-xs font-mono flex-1 break-all">
              {newApiKey}
            </code>
            <button
              onClick={handleCopyKey}
              className="px-4 py-2.5 bg-primary text-primary-foreground text-xs uppercase tracking-widest font-medium hover:opacity-90"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}

      {/* Projects Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Create New Project */}
        <div className="p-6 border border-border bg-card">
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">
            (01) — New Tenant
          </p>
          <h2 className="text-base font-medium mb-4">Create Project</h2>
          {error && <p className="text-red-400 text-xs mb-3">{error}</p>}
          <form onSubmit={handleCreateProject} className="space-y-3">
            <input
              type="text"
              placeholder="e.g. E-Commerce Store"
              className="w-full px-3 py-2 bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-white"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              required
            />
            <button
              type="submit"
              className="w-full py-2.5 bg-primary text-primary-foreground text-xs uppercase tracking-widest font-medium hover:opacity-90 transition-opacity"
            >
              Create & Get Key
            </button>
          </form>
        </div>

        {/* My Projects List */}
        <div className="lg:col-span-2 p-6 border border-border bg-card">
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">
            (02) — Select Active Project ({projects.length})
          </p>
          {projects.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Create your first project on the left to unlock SDK services.
            </p>
          ) : (
            <div className="divide-y divide-border border border-border">
              {projects.map((proj) => {
                const isActive = proj.id === selectedProjectId;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => setSelectedProjectId(proj.id)}
                    className={`w-full text-left p-3.5 flex items-center justify-between transition-colors ${
                      isActive
                        ? "bg-secondary border-l-2 border-l-white"
                        : "bg-background hover:bg-secondary/50"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-medium">{proj.name}</p>
                      <p className="text-[11px] font-mono text-muted-foreground mt-0.5">
                        {proj.id}
                      </p>
                    </div>
                    <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      {isActive ? "Active" : new Date(proj.createdAt).toLocaleDateString()}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* SDK Features Grid */}
      <div>
        <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-4">
          (03) — SDK Modules
        </p>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {/* LIVE Module: Notification Engine */}
          <button
            type="button"
            onClick={() => setShowNotifications((v) => !v)}
            className={`text-left p-5 border transition-colors ${
              showNotifications
                ? "border-white bg-secondary"
                : "border-border bg-card hover:border-muted-foreground"
            }`}
          >
            <span className="text-[10px] uppercase tracking-widest px-2 py-0.5 border border-emerald-800 text-emerald-400">
              Live
            </span>
            <h3 className="text-sm font-medium mt-3">Notification Engine</h3>
            <p className="text-xs text-muted-foreground mt-1">
              Kafka + Redis rate-limited SMTP & In-App dispatch.
            </p>
          </button>

          {/* Upcoming Modules */}
          {[
            {
              title: "Realtime Chat",
              desc: "WebSockets + Redis Pub/Sub live messaging.",
            },
            {
              title: "User Auth SDK",
              desc: "Login, signup, and OTP flows for end-users.",
            },
            {
              title: "Cloud Storage",
              desc: "Upload and serve app media and files.",
            },
          ].map((mod) => (
            <div
              key={mod.title}
              className="p-5 border border-border bg-card opacity-60"
            >
              <span className="text-[10px] uppercase tracking-widest px-2 py-0.5 border border-border text-muted-foreground">
                Upcoming
              </span>
              <h3 className="text-sm font-medium mt-3">{mod.title}</h3>
              <p className="text-xs text-muted-foreground mt-1">{mod.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Active Notification Console */}
      {showNotifications && selectedProject && (
        <NotificationConsole project={selectedProject} />
      )}
    </div>
  );
}