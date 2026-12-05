import React, { useState, useEffect } from "react";
import { BrowserRouter as Router, Routes, Route, useNavigate, Link } from "react-router-dom";
import Hero from "./components/Hero";
import Navbar from "./components/Navbar";
import Login from "./components/Login";
import Setup from "./components/Setup";
import DeveloperDashboard from "./pages/DeveloperDashboard";
import { api } from "./lib/api";

// 1. PUBLIC HOME PAGE FOR DEVELOPERS
function Home() {
  return (
    <>
      <Navbar />
      <Hero
        title="Your Personal Backend-as-a-Service."
        subtitle="Create a project, copy your API key, and plug Kernel SDK into your app."
      />
    </>
  );
}

// 2. DEVELOPER SIGN UP PAGE
function Register() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/auth/register", { email, password });
      navigate("/login");
    } catch (err: any) {
      setError(err.response?.data?.error || "Registration failed");
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen p-4">
      <div className="p-6 border border-gray-800 rounded w-96 bg-gray-900">
        <h2 className="text-xl font-bold mb-2">Developer Sign Up</h2>
        <p className="text-sm text-gray-400 mb-6">Create an account to get your SDK API keys</p>
        {error && <p className="mb-4 text-sm text-red-400">{error}</p>}

        <form onSubmit={handleRegister} className="flex flex-col gap-4">
          <input
            type="email"
            placeholder="Developer Email"
            className="p-2 bg-gray-950 border border-gray-700 rounded text-white"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            type="password"
            placeholder="Password"
            className="p-2 bg-gray-950 border border-gray-700 rounded text-white"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" className="p-2 bg-white text-black font-medium rounded hover:opacity-90">
            Create Account
          </button>
        </form>
        <p className="mt-4 text-sm text-gray-400 text-center">
          Already have an account? <Link to="/login" className="text-white underline">Login</Link>
        </p>
      </div>
    </div>
  );
}
 
function SuperAdminDashboard() {
  const [developers, setDevelopers] = useState<any[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/projects/super-admin")
      .then((res) => setDevelopers(res.data.developers))
      .catch((err) => setError(err.response?.data?.error || "Access denied"));
  }, []);

  return (
    <div className="max-w-4xl mx-auto p-8">
      <h1 className="text-2xl font-bold mb-1">Master Admin Control Panel</h1>
      <p className="text-gray-400 mb-8">Overview of all developers registered on your Kernel SDK platform.</p>

      {error && <p className="text-red-400 mb-4">{error}</p>}

      <div className="p-6 border border-gray-800 bg-gray-900 rounded mb-6">
        <p className="text-lg">
          Total Developers Using SDK: <span className="font-bold text-white">{developers.length}</span>
        </p>
      </div>

      <div className="border border-gray-800 bg-gray-900 rounded overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-gray-800 bg-gray-950 text-sm text-gray-400">
              <th className="p-4">Developer Email</th>
              <th className="p-4">Joined Date</th>
              <th className="p-4">Projects Created</th>
            </tr>
          </thead>
          <tbody>
            {developers.map((dev) => (
              <tr key={dev.id} className="border-b border-gray-800 text-sm">
                <td className="p-4">{dev.email}</td>
                <td className="p-4 text-gray-400">{new Date(dev.createdAt).toLocaleString()}</td>
                <td className="p-4 font-bold">{dev._count?.projects || 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/register" element={<Register />} />
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<DeveloperDashboard />} />

        {/* SECRET MASTER ADMIN ROUTES */}
        <Route path="/secret-setup" element={<Setup />} />
        <Route path="/super-admin" element={<SuperAdminDashboard />} />
      </Routes>
    </Router>
  );
}