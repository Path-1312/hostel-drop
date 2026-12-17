"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/ui/Icon";
import { Screen, TopBar } from "@/components/ui/bits";
import { useMe } from "@/components/stage/me";
import { refreshAll } from "@/components/usePoll";

type Step = "intro" | "email" | "otp" | "hostel" | "done";
const ORDER: Step[] = ["intro", "email", "otp", "hostel", "done"];
const CODE = "4729";

async function post(body: unknown) {
  const r = await fetch("/api/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return r.json();
}

/**
 * S1: unlock Hostel Drop. Swiggy Student Rewards verification (college email + code), then
 * the student's hostel and its Drop spot. Simulated for pilot: MCP has no Student Rewards tool.
 */
export default function Verify() {
  const router = useRouter();
  const { me, reload } = useMe();
  const [step, setStep] = useState<Step>("intro");
  const [typed, setTyped] = useState("");
  const [hostelId, setHostelId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (me?.profile.verified && step === "intro") {
      setHostelId(me.profile.hostelId);
      setStep("done");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.profile.verified]);

  // the code "arrives" and fills itself in, like OTP autofill
  useEffect(() => {
    if (step !== "otp") return;
    setTyped("");
    let i = 0;
    const t = setInterval(() => {
      i++;
      setTyped(CODE.slice(0, i));
      if (i >= CODE.length) {
        clearInterval(t);
        setTimeout(async () => {
          await post({ step: "otp" });
          setStep("hostel");
        }, 500);
      }
    }, 280);
    return () => clearInterval(t);
  }, [step]);

  const idx = ORDER.indexOf(step);
  const hostel = me?.campusHostels.find((h) => h.id === hostelId);
  const email = me?.profile.email ?? "student@iitgn.ac.in";

  return (
    <Screen
      header={<TopBar title="Hostel Drop" sub="Swiggy Student Rewards" backHref="/" />}
      footer={
        <div style={{ padding: "12px 20px 34px", background: "#fff" }}>
          {step === "intro" && (
            <button className="btn block" onClick={() => setStep("email")}>
              Verify with Student Rewards
            </button>
          )}
          {step === "email" && (
            <button
              className="btn block"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await post({ step: "email" });
                setBusy(false);
                setStep("otp");
              }}
            >
              Send code
            </button>
          )}
          {step === "otp" && (
            <button className="btn block" disabled>
              Verifying…
            </button>
          )}
          {step === "hostel" && (
            <button className="btn block" disabled={!hostelId} onClick={() => setStep("done")}>
              Continue
            </button>
          )}
          {step === "done" && (
            <button
              className="btn block dark"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                if (!me?.profile.verified && hostelId) await post({ step: "hostel", hostelId });
                await reload();
                refreshAll();
                router.push(me?.profile.verified ? "/drop" : "/");
              }}
            >
              {me?.profile.verified ? "Go to Hostel Drop" : "Start using Hostel Drop"}
            </button>
          )}
        </div>
      }
    >
      <div className="verify">
        <div className="v-steps">
          {[1, 2, 3, 4].map((n) => (
            <i key={n} className={idx >= n ? "on" : ""} />
          ))}
        </div>

        {step === "intro" && (
          <>
            <div className="v-hero">
              <div className="vh-icon">
                <Icon name="building" size={26} />
              </div>
              <div>
                <b style={{ color: "var(--ink)", fontSize: 15 }}>Delivery for your whole hostel, one rider</b>
                <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>Order from city kitchens for a fixed Drop time.</p>
              </div>
            </div>
            <h2>Real meals for less, together</h2>
            <p className="v-sub">Hostel Drop is a delivery mode inside Swiggy for students who live in participating hostels.</p>
            <div className="how">
              <div className="how-step">
                <span className="hs-n">1</span>
                <div>
                  <b>Pick a Drop slot</b>
                  <p>Fixed times like 1:15, 8:45 and 11:30 PM. Order before cut-off.</p>
                </div>
              </div>
              <div className="how-step">
                <span className="hs-n">2</span>
                <div>
                  <b>Delivery falls as your hostel joins</b>
                  <p>₹30 to start, ₹15 at 5 orders, FREE at 15. Everyone pays the final fee.</p>
                </div>
              </div>
              <div className="how-step">
                <span className="hs-n">3</span>
                <div>
                  <b>Collect at your hostel entrance</b>
                  <p>One rider brings the whole Drop. Show your OTP and pick up your bag.</p>
                </div>
              </div>
            </div>
          </>
        )}

        {step === "email" && (
          <>
            <h2>Verify you&apos;re a student</h2>
            <p className="v-sub">We&apos;ll send a code to your college email. Same check as Swiggy Student Rewards.</p>
            <div className="v-field">
              <label>College email</label>
              <div className="v-input focus">
                <Icon name="mail" size={20} style={{ color: "var(--muted)" }} />
                {email}
              </div>
            </div>
            <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 12, display: "flex", gap: 6, alignItems: "center" }}>
              <Icon name="shield" size={16} /> Only used to confirm your college. Never shared.
            </p>
          </>
        )}

        {step === "otp" && (
          <>
            <h2>Enter the code</h2>
            <p className="v-sub">Sent to {email}</p>
            <div className="otp-boxes">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={typed[i] ? "filled" : ""}>
                  {typed[i] ?? ""}
                </span>
              ))}
            </div>
            <p style={{ fontSize: 12.5, color: "var(--green-deep)", marginTop: 14, fontWeight: 700, display: "flex", gap: 6, alignItems: "center" }}>
              <Icon name="check" size={16} stroke={2.6} /> Code read automatically
            </p>
          </>
        )}

        {step === "hostel" && (
          <>
            <h2>Which hostel do you live in?</h2>
            <p className="v-sub">Hostel Drop is in pilot at IIT Gandhinagar. Your Drop spot depends on your hostel.</p>
            <div className="hostel-grid">
              {me?.campusHostels.map((h) => (
                <button
                  key={h.name}
                  className={`hostel-opt ${h.live ? "live" : ""} ${h.id && h.id === hostelId ? "sel" : ""}`}
                  disabled={!h.live}
                  onClick={() => h.id && setHostelId(h.id)}
                >
                  {h.name}
                  <small>{h.live ? "Drops live" : "Coming soon"}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {step === "done" && (
          <>
            <div style={{ width: 64, height: 64, borderRadius: 22, background: "var(--green)", color: "#fff", display: "grid", placeItems: "center", marginBottom: 16 }}>
              <Icon name="check" size={34} stroke={3} />
            </div>
            <h2>You&apos;re in, {me?.profile.name ?? "there"}!</h2>
            <p className="v-sub">Hostel Drop is unlocked for {hostel?.name ?? me?.hostel.name}.</p>
            <div className="v-hero" style={{ marginTop: 20, marginBottom: 0 }}>
              <div className="vh-icon">
                <Icon name="pin" size={24} />
              </div>
              <div>
                <p style={{ fontSize: 12, color: "var(--muted)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em" }}>Your Drop spot</p>
                <b style={{ color: "var(--ink)", fontSize: 16 }}>{hostel?.name ?? me?.hostel.name} main entrance</b>
                <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>The rider hands over every bag here.</p>
              </div>
            </div>
            <div className="how" style={{ marginTop: 22 }}>
              <div className="how-step">
                <span className="hs-n" style={{ background: "var(--orange)" }}>
                  <Icon name="clock" size={15} />
                </span>
                <div>
                  <b>Today&apos;s Drops</b>
                  <p>1:15 PM lunch · 8:45 PM dinner · 11:30 PM late night</p>
                </div>
              </div>
              <div className="how-step">
                <span className="hs-n" style={{ background: "var(--orange)" }}>
                  <Icon name="bell" size={15} />
                </span>
                <div>
                  <b>Mess Pulse</b>
                  <p>Rate the mess menu in one tap. When many skip it, extra Drops open.</p>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </Screen>
  );
}
