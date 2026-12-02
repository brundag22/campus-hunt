import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QrCode, Trophy, Settings, Compass, AlertCircle, Loader2, Lock, AlertTriangle } from 'lucide-react';
import TeamSelector from './components/TeamSelector.jsx';
import QrScannerView from './components/QrScannerView.jsx';
import ActiveQuestionView from './components/ActiveQuestionView.jsx';
import LiveTrackerGrid from './components/LiveTrackerGrid.jsx';
import LeaderboardView from './components/LeaderboardView.jsx';
import OrganizerPanel from './components/OrganizerPanel.jsx';
import {
  scanAndLockQr,
  submitQrAnswers,
  subscribeToHuntData,
} from './services/huntService.js';

const SESSION_TEAM_KEY = 'campus_hunt_selected_team_id_v1';

function readInitialQrParam() {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return params.get('qr')?.trim() || '';
}

export default function App() {
  const [initialQrToken] = useState(readInitialQrParam);
  const [isQrPlayerMode] = useState(() => Boolean(initialQrToken));
  const [showPlayerCameraScanner, setShowPlayerCameraScanner] = useState(false);

  const [activeTab, setActiveTab] = useState('play');
  const [teams, setTeams] = useState([]);
  const [qrs, setQrs] = useState([]);
  const [teamsLoaded, setTeamsLoaded] = useState(false);
  const [qrsLoaded, setQrsLoaded] = useState(false);
  const [syncMode, setSyncMode] = useState('local');
  const [listenerError, setListenerError] = useState('');

  const [selectedTeamId, setSelectedTeamId] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_TEAM_KEY) || '';
    } catch {
      return '';
    }
  });

  const [pendingUrlToken, setPendingUrlToken] = useState(initialQrToken);
  const [activeQrId, setActiveQrId] = useState(null);
  const [submissionOutcome, setSubmissionOutcome] = useState(null);
  const [scanStatus, setScanStatus] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const autoClaimKeyRef = useRef('');

  // Subscribe to real-time Firestore (or local demo) state
  useEffect(() => {
    const unsub = subscribeToHuntData({
      onTeams: (nextTeams) => {
        setTeams(nextTeams);
        setTeamsLoaded(true);
      },
      onQrs: (nextQrs) => {
        setQrs(nextQrs);
        setQrsLoaded(true);
      },
      onModeChange: (mode) => setSyncMode(mode),
      onError: (msg) => setListenerError(msg),
    });
    return () => unsub();
  }, []);

  const isDataLoaded = teamsLoaded && qrsLoaded;

  const selectedTeam = useMemo(
    () => teams.find((t) => t.team_id === selectedTeamId) || null,
    [teams, selectedTeamId]
  );

  // Automatically resume if the selected team currently holds an active lock
  const teamActiveLockedQr = useMemo(() => {
    if (!selectedTeamId) return null;
    const now = Date.now();
    return (
      qrs.find(
        (q) =>
          q.status === 'LOCKED_IN_PROGRESS' &&
          q.locked_by_team_id === selectedTeamId &&
          (!q.lock_expires_at || now < q.lock_expires_at)
      ) || null
    );
  }, [qrs, selectedTeamId]);

  const activeQr = useMemo(() => {
    if (activeQrId) {
      return qrs.find((q) => q.qr_id === activeQrId) || null;
    }
    return teamActiveLockedQr;
  }, [qrs, activeQrId, teamActiveLockedQr]);

  const handleSelectTeam = (teamId) => {
    setSelectedTeamId(teamId);
    setScanStatus(null);
    setSubmissionOutcome(null);
    setActiveQrId(null);
    try {
      sessionStorage.setItem(SESSION_TEAM_KEY, teamId);
    } catch {
      // Ignore sessionStorage failures
    }
  };

  const handleClearTeam = () => {
    setSelectedTeamId('');
    setScanStatus(null);
    setSubmissionOutcome(null);
    setActiveQrId(null);
    autoClaimKeyRef.current = '';
    try {
      sessionStorage.removeItem(SESSION_TEAM_KEY);
    } catch {
      // Ignore
    }
  };

  const clearUrlQueryParam = () => {
    setPendingUrlToken('');
    if (typeof window !== 'undefined' && window.location.search.includes('qr=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('qr');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  };

  const handleScanSubmit = useCallback(
    async (rawInput) => {
      if (!selectedTeamId) {
        setScanStatus({ code: 'NO_TEAM', message: 'Please select your Team ID first.' });
        return;
      }

      setIsScanning(true);
      setScanStatus(null);
      setSubmissionOutcome(null);
      setShowPlayerCameraScanner(false);

      try {
        const res = await scanAndLockQr({
          teamId: selectedTeamId,
          rawInput,
          knownQrs: qrs,
        });

        clearUrlQueryParam();

        if (!res.ok) {
          setScanStatus(res);
          return;
        }

        setActiveQrId(res.qr.qr_id);
        setActiveTab('play');
      } catch (err) {
        setScanStatus({
          code: 'ERROR',
          message: err?.message || 'Transaction failed while locking QR code.',
        });
      } finally {
        setIsScanning(false);
      }
    },
    [selectedTeamId, qrs]
  );

  // In QR Player Mode (?qr=TOKEN), immediately lock and open the 3-question view once team & data are ready
  useEffect(() => {
    if (!isQrPlayerMode || !isDataLoaded || !selectedTeam || !pendingUrlToken) return;
    const attemptKey = `${selectedTeam.team_id}:${pendingUrlToken}`;
    if (autoClaimKeyRef.current === attemptKey) return;
    autoClaimKeyRef.current = attemptKey;
    handleScanSubmit(pendingUrlToken);
  }, [isQrPlayerMode, isDataLoaded, selectedTeam, pendingUrlToken, handleScanSubmit]);

  const handleSubmitAnswers = useCallback(
    async (answers, timedOut = false) => {
      if (!selectedTeamId || !activeQr) return;
      setIsSubmitting(true);
      try {
        const res = await submitQrAnswers({
          teamId: selectedTeamId,
          qrId: activeQr.qr_id,
          answers,
          timedOut,
        });

        if (res.ok) {
          setSubmissionOutcome(res);
        } else {
          setScanStatus({ code: 'SUBMIT_ERROR', message: res.message || 'Submission failed.' });
          setActiveQrId(null);
        }
      } catch (err) {
        setScanStatus({
          code: 'SUBMIT_ERROR',
          message: err?.message || 'Network error submitting answers.',
        });
      } finally {
        setIsSubmitting(false);
      }
    },
    [selectedTeamId, activeQr]
  );

  const handleBackToScanner = () => {
    setSubmissionOutcome(null);
    setActiveQrId(null);
    setScanStatus(null);
    if (isQrPlayerMode) {
      setShowPlayerCameraScanner(true);
    }
  };

  const showQuestionScreen = Boolean(
    selectedTeam &&
      (submissionOutcome ||
        (activeQr &&
          activeQr.status === 'LOCKED_IN_PROGRESS' &&
          activeQr.locked_by_team_id === selectedTeamId))
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md no-print">
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 font-black shadow-lg shadow-emerald-500/25">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-white leading-none">
                Campus Hunt — Round 1
              </h1>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[11px] text-slate-400">
                  {isQrPlayerMode ? 'QR Question Checkpoint (3 Questions)' : 'QR Code Hunt (50 QRs • 500 Pts)'}
                </span>
                {!isQrPlayerMode && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      syncMode === 'firestore'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        syncMode === 'firestore' ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    {syncMode === 'firestore' ? 'Firestore Live' : 'Local Demo'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {!isQrPlayerMode && (
            <nav className="flex items-center gap-1.5 rounded-xl bg-slate-900 p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab('play')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTab === 'play'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <QrCode className="h-3.5 w-3.5" /> Play / Scan
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('board')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTab === 'board'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Trophy className="h-3.5 w-3.5" /> Live Board
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('organizer')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTab === 'organizer'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Settings className="h-3.5 w-3.5" /> Organizer
              </button>
            </nav>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 space-y-5">
        {listenerError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200 flex items-center gap-2 no-print">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            <span>Firestore Error: {listenerError}</span>
          </div>
        )}

        {/* STRICT PLAYER QUESTION-ONLY VIEW (when opened from a QR code ?qr=TOKEN) */}
        {isQrPlayerMode ? (
          <div className="space-y-4 max-w-2xl mx-auto">
            {!isDataLoaded ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-10 text-center space-y-3">
                <Loader2 className="h-8 w-8 text-emerald-400 animate-spin mx-auto" />
                <p className="text-sm font-semibold text-white">Loading QR checkpoint...</p>
              </div>
            ) : (
              <>
                <TeamSelector
                  teams={teams}
                  selectedTeam={selectedTeam}
                  onSelectTeam={handleSelectTeam}
                  onClearTeam={handleClearTeam}
                  hideOrganizerButton
                  disableSwitch={Boolean(
                    activeQr &&
                      activeQr.status === 'LOCKED_IN_PROGRESS' &&
                      activeQr.locked_by_team_id === selectedTeamId &&
                      !submissionOutcome
                  )}
                  promptText="Select your Team ID to unlock and answer the 3 questions for this QR code."
                />

                {selectedTeam && isScanning && (
                  <div className="rounded-2xl border border-emerald-500/30 bg-slate-900/90 p-10 text-center space-y-3">
                    <Loader2 className="h-8 w-8 text-emerald-400 animate-spin mx-auto" />
                    <p className="text-sm font-semibold text-white">
                      Claiming QR code &amp; loading your 3 questions...
                    </p>
                  </div>
                )}

                {selectedTeam && !isScanning && showQuestionScreen && (
                  <ActiveQuestionView
                    qr={activeQr || submissionOutcome?.qr}
                    team={selectedTeam}
                    submissionOutcome={submissionOutcome}
                    isSubmitting={isSubmitting}
                    onSubmitAnswers={handleSubmitAnswers}
                    onBackToScanner={handleBackToScanner}
                    qrPlayerOnly
                  />
                )}

                {selectedTeam && !isScanning && !showQuestionScreen && scanStatus && !showPlayerCameraScanner && (
                  <div className="space-y-4">
                    <div
                      className={`rounded-2xl border p-5 flex items-start gap-3 ${
                        scanStatus.code === 'LOCKED_BY_OTHER'
                          ? 'border-amber-500/50 bg-amber-500/10 text-amber-200'
                          : 'border-rose-500/50 bg-rose-500/10 text-rose-200'
                      }`}
                    >
                      {scanStatus.code === 'LOCKED_BY_OTHER' ? (
                        <Lock className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-bold text-base">{scanStatus.message}</p>
                        {scanStatus.qr?.qr_id && (
                          <p className="text-xs opacity-80 mt-1">
                            Checkpoint: <span className="font-mono font-semibold">{scanStatus.qr.qr_id}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowPlayerCameraScanner(true)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 px-4 text-sm font-bold text-slate-950 hover:bg-emerald-400 transition"
                    >
                      <QrCode className="h-4 w-4" /> Scan Another QR Code
                    </button>
                  </div>
                )}

                {selectedTeam && !isScanning && !showQuestionScreen && (showPlayerCameraScanner || !scanStatus) && (
                  <QrScannerView
                    selectedTeam={selectedTeam}
                    pendingUrlToken={pendingUrlToken}
                    onClearPendingUrlToken={clearUrlQueryParam}
                    onScanSubmit={handleScanSubmit}
                    scanStatus={scanStatus}
                    isProcessing={isScanning}
                  />
                )}
              </>
            )}
          </div>
        ) : (
          <>
            {activeTab === 'play' && (
              <div className="space-y-4 max-w-3xl mx-auto">
                <TeamSelector
                  teams={teams}
                  selectedTeam={selectedTeam}
                  onSelectTeam={handleSelectTeam}
                  onClearTeam={handleClearTeam}
                  onGoToOrganizer={() => setActiveTab('organizer')}
                />

                {showQuestionScreen ? (
                  <ActiveQuestionView
                    qr={activeQr || submissionOutcome?.qr}
                    team={selectedTeam}
                    submissionOutcome={submissionOutcome}
                    isSubmitting={isSubmitting}
                    onSubmitAnswers={handleSubmitAnswers}
                    onBackToScanner={handleBackToScanner}
                  />
                ) : (
                  <QrScannerView
                    selectedTeam={selectedTeam}
                    pendingUrlToken={pendingUrlToken}
                    onClearPendingUrlToken={clearUrlQueryParam}
                    onScanSubmit={handleScanSubmit}
                    scanStatus={scanStatus}
                    isProcessing={isScanning}
                  />
                )}
              </div>
            )}

            {activeTab === 'board' && (
              <div className="space-y-5">
                <LeaderboardView teams={teams} selectedTeamId={selectedTeamId} />
                <LiveTrackerGrid qrs={qrs} />
              </div>
            )}

            {activeTab === 'organizer' && (
              <OrganizerPanel teams={teams} qrs={qrs} syncMode={syncMode} />
            )}
          </>
        )}
      </main>
    </div>
  );
}
