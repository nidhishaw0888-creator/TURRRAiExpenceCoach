import { useState } from "react";
import { Dashboard } from "./components/Dashboard";
import { Login } from "./components/Login";
import { Register } from "./components/Register";
import { AuthProvider, useAuth } from "./context/AuthContext";

function AppShell() {
  const { user, loading, justLoggedIn, clearJustLoggedIn, login, register, logout } =
    useAuth();
  const [authView, setAuthView] = useState("login");

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-slate-600">
        <span className="animate-bounce text-4xl">🐸</span>
        <p className="font-display text-sm font-bold">Loading TURRR...</p>
      </div>
    );
  }

  if (!user) {
    if (authView === "register") {
      return (
        <Register
          onRegister={register}
          onSwitchToLogin={() => setAuthView("login")}
        />
      );
    }
    return (
      <Login
        onLogin={login}
        onSwitchToRegister={() => setAuthView("register")}
      />
    );
  }

  return (
    <Dashboard
      user={user}
      justLoggedIn={justLoggedIn}
      onClearJustLoggedIn={clearJustLoggedIn}
      onLogout={logout}
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
