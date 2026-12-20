import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth, useClerk, useUser } from '@clerk/react';
import { AppShell } from './components/common/AppShell';
import { ConfirmDialog } from './components/common/ConfirmDialog';
import { AuthScreen } from './components/auth/AuthScreen';
import { LoadingScreen } from './components/auth/LoadingScreen';
import { WelcomeScreen } from './components/auth/WelcomeScreen';
import { MainMenu } from './components/dashboard/MainMenu';
import { MissionBriefingScreen } from './components/dashboard/MissionBriefingScreen';
import { expandMissionForBigArena } from './game/maps/arenaExpander';
import { CAMPAIGN_MISSIONS } from './game/maps/campaignMissions';

const CampaignSelectScreen = lazy(() =>
  import('./components/dashboard/CampaignSelectScreen').then((m) => ({
    default: m.CampaignSelectScreen,
  }))
);
const GameViewport = lazy(() =>
  import('./components/dashboard/GameViewport').then((m) => ({ default: m.GameViewport }))
);
const ResultsScreen = lazy(() =>
  import('./components/dashboard/ResultsScreen').then((m) => ({ default: m.ResultsScreen }))
);
const SettingsScreen = lazy(() =>
  import('./components/dashboard/SettingsScreen').then((m) => ({ default: m.SettingsScreen }))
);
const LeaderboardScreen = lazy(() =>
  import('./components/leaderboard/LeaderboardScreen').then((m) => ({
    default: m.LeaderboardScreen,
  }))
);
const FriendsScreen = lazy(() =>
  import('./components/multiplayer/FriendsScreen').then((m) => ({ default: m.FriendsScreen }))
);
const MultiplayerLobbyScreen = lazy(() =>
  import('./components/multiplayer/MultiplayerLobbyScreen').then((m) => ({
    default: m.MultiplayerLobbyScreen,
  }))
);
const ProfileScreen = lazy(() =>
  import('./components/profile/ProfileScreen').then((m) => ({ default: m.ProfileScreen }))
);
import { registerClerkTokenGetter } from './services/authentication/clerkSession';
import {
  loadOrCreateClerkProfile,
  recordMissionOutcome,
  updateProfileSettingsAndAppearance,
} from './services/database/profileService';
import {
  clearGuestProfile,
  createDefaultGuestProfile,
  loadGuestProfile,
  loadLocalSettings,
  saveGuestProfile,
  saveLocalSettings,
} from './services/storage/localProgress';
import {
  DifficultyLevel,
  GameState,
  Mission,
  MissionResult,
  Player,
  ScreenId,
  Settings,
} from './types/game';
import { audioEngine } from './utils/audio';

interface AppProps {
  clerkEnabled: boolean;
}

interface AppContentProps {
  clerkEnabled: boolean;
  authReady: boolean;
  player: Player | null;
  setPlayer: React.Dispatch<React.SetStateAction<Player | null>>;
  screen: ScreenId;
  setScreen: React.Dispatch<React.SetStateAction<ScreenId>>;
  onSignOutClerk?: () => Promise<void>;
}

const AppContent: React.FC<AppContentProps> = ({
  clerkEnabled,
  authReady,
  player,
  setPlayer,
  screen,
  setScreen,
  onSignOutClerk,
}) => {
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('NORMAL');
  const [selectedMission, setSelectedMission] = useState<Mission>(CAMPAIGN_MISSIONS[0]);
  const expandedCampaignMission = useMemo(
    () => expandMissionForBigArena(selectedMission, { mode: 'campaign' }),
    [selectedMission]
  );
  const [missionResult, setMissionResult] = useState<MissionResult | null>(null);
  const [inviteRoomCode, setInviteRoomCode] = useState<string | undefined>(undefined);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  // Sync audio & reduced motion with current settings
  useEffect(() => {
    const s = player?.settings ?? loadLocalSettings();
    audioEngine.updateSettings({
      musicVolume: s.musicVolume,
      sfxVolume: s.sfxVolume,
      muted: s.muted,
    });
    if (s.reducedMotion) {
      document.documentElement.classList.add('reduced-motion');
    } else {
      document.documentElement.classList.remove('reduced-motion');
    }
  }, [player?.settings]);

  const handlePlayAsGuest = (callsign?: string) => {
    const existing = loadGuestProfile();
    const guest =
      existing && !callsign?.trim() ? existing : createDefaultGuestProfile(callsign);
    saveGuestProfile(guest);
    setPlayer(guest);
    setScreen('menu');
  };

  const handleLogoutConfirm = async () => {
    setLogoutConfirmOpen(false);
    if (player && !player.isGuest && onSignOutClerk) {
      await onSignOutClerk();
    } else {
      clearGuestProfile();
    }
    setPlayer(null);
    setScreen('welcome');
  };

  const handleUpdateSettings = async (partial: Partial<Settings>) => {
    if (!player) {
      const merged = { ...loadLocalSettings(), ...partial };
      saveLocalSettings(merged);
      return;
    }
    const updated = await updateProfileSettingsAndAppearance(player, {
      settings: { ...player.settings, ...partial },
    });
    setPlayer(updated);
  };

  const handleSaveProfile = async (
    updates: Partial<Pick<Player, 'username' | 'avatar' | 'cosmeticSuit'>>
  ) => {
    if (!player) return;
    const updated = await updateProfileSettingsAndAppearance(player, updates);
    setPlayer(updated);
  };

  const handleSelectMission = (mission: Mission) => {
    setSelectedMission(mission);
    setScreen('briefing');
  };

  const handleCompleteMission = async (won: boolean, finalState: GameState) => {
    if (!player) return;
    const primaryObjs = finalState.objectives.filter((o) => o.primary);
    const secondaryObjs = finalState.objectives.filter((o) => !o.primary);
    const primaryCompleted = primaryObjs.filter((o) => o.completed).length;
    const secondaryCompleted = secondaryObjs.filter((o) => o.completed).length;

    const diffBonus = difficulty === 'HARD' ? 1.25 : difficulty === 'EASY' ? 0.85 : 1.0;
    const rawXp = won
      ? Math.round(
          (selectedMission.xpReward +
            (secondaryCompleted === secondaryObjs.length && secondaryObjs.length > 0
              ? selectedMission.bonusXpReward
              : 0)) *
            diffBonus
        )
      : Math.min(40, primaryCompleted * 15);

    let stars = 0;
    if (won) {
      stars = 1;
      if (finalState.timesDetected <= 1) stars = 2;
      if (finalState.timesDetected === 0 && secondaryCompleted >= secondaryObjs.length) stars = 3;
    }

    const nextMission = CAMPAIGN_MISSIONS.find((m) => m.index === selectedMission.index + 1);

    const draftResult: MissionResult = {
      missionId: selectedMission.id,
      missionTitle: selectedMission.title,
      success: won,
      elapsedSec: finalState.elapsedSec,
      timesDetected: finalState.timesDetected,
      primaryCompleted,
      primaryTotal: primaryObjs.length,
      secondaryCompleted,
      secondaryTotal: secondaryObjs.length,
      stars,
      xpEarned: rawXp,
      newlyUnlockedAchievements: [],
      nextMissionId: nextMission?.id ?? null,
      failureReason: finalState.failureReason,
    };

    const { updatedPlayer, newlyUnlocked } = await recordMissionOutcome(
      player,
      draftResult,
      difficulty
    );
    setPlayer(updatedPlayer);
    setMissionResult({ ...draftResult, newlyUnlockedAchievements: newlyUnlocked });
    setScreen('results');
  };

  if (!authReady || screen === 'loading') {
    return <LoadingScreen />;
  }

  // Fullscreen Three.js 3D Game Viewport (Screen 8 & 9)
  if (screen === 'game' && player) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <GameViewport
          mission={expandedCampaignMission}
          difficulty={difficulty}
          player={player}
          onUpdateSettings={handleUpdateSettings}
          onCompleteMission={handleCompleteMission}
          onAbortMission={() => setScreen('campaign')}
        />
      </Suspense>
    );
  }

  return (
    <AppShell
      activeScreen={screen}
      player={player}
      onNavigate={(next) => {
        if (!player && next !== 'welcome' && next !== 'auth') {
          setScreen('auth');
          return;
        }
        setInviteRoomCode(undefined);
        setScreen(next);
      }}
      onLogoutRequest={() => setLogoutConfirmOpen(true)}
    >
      {screen === 'welcome' && (
        <WelcomeScreen
          onPlayAsGuest={() => handlePlayAsGuest()}
          onNavigate={setScreen}
        />
      )}

      {screen === 'auth' && (
        <AuthScreen
          clerkEnabled={clerkEnabled}
          initialMode={
            window.location.pathname.includes('sign-up') || window.location.hash.includes('sign-up')
              ? 'register'
              : 'login'
          }
          hasActiveGuest={Boolean(player?.isGuest)}
          onContinueGuest={(callsign) => handlePlayAsGuest(callsign)}
          onBack={() => setScreen(player ? 'menu' : 'welcome')}
        />
      )}

      {screen === 'menu' && player && (
        <MainMenu
          player={player}
          onNavigate={setScreen}
          onSelectMission={handleSelectMission}
          onLogoutRequest={() => setLogoutConfirmOpen(true)}
        />
      )}

      <Suspense fallback={<div className="min-h-[60vh] flex items-center justify-center text-xs font-mono-tabular text-cyan-300">Loading sector...</div>}>
      {screen === 'campaign' && player && (
        <CampaignSelectScreen
          player={player}
          difficulty={difficulty}
          onChangeDifficulty={setDifficulty}
          onSelectMission={handleSelectMission}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'briefing' && player && (
        <MissionBriefingScreen
          mission={selectedMission}
          difficulty={difficulty}
          onChangeDifficulty={setDifficulty}
          onDeploy={() => setScreen('game')}
          onBack={() => setScreen('campaign')}
        />
      )}

      {screen === 'results' && missionResult && (
        <ResultsScreen
          result={missionResult}
          onReplay={() => setScreen('game')}
          onNextMission={(nextId) => {
            const next = CAMPAIGN_MISSIONS.find((m) => m.id === nextId);
            if (next) {
              setSelectedMission(next);
              setScreen('briefing');
            }
          }}
          onReturnCampaign={() => setScreen('campaign')}
        />
      )}

      {screen === 'profile' && player && (
        <ProfileScreen
          player={player}
          onSaveProfile={handleSaveProfile}
          onOpenLogin={() => setScreen('auth')}
        />
      )}

      {screen === 'multiplayer' && player && (
        <MultiplayerLobbyScreen
          player={player}
          initialInviteCode={inviteRoomCode}
          onUpdateSettings={handleUpdateSettings}
        />
      )}

      {screen === 'friends' && player && (
        <FriendsScreen
          player={player}
          onOpenLogin={() => setScreen('auth')}
          onJoinRoomCode={(code) => {
            setInviteRoomCode(code);
            setScreen('multiplayer');
          }}
        />
      )}

      {screen === 'leaderboard' && player && <LeaderboardScreen player={player} />}

      {screen === 'settings' && player && (
        <SettingsScreen settings={player.settings} onUpdate={handleUpdateSettings} />
      )}
      </Suspense>

      <ConfirmDialog
        open={logoutConfirmOpen}
        title={player?.isGuest ? 'Switch Operative Profile?' : 'Sign Out?'}
        message={
          player?.isGuest
            ? 'You will return to the welcome screen to sign in or start a new guest profile.'
            : 'Are you sure you want to sign out of your Shadow Protocol account?'
        }
        confirmLabel={player?.isGuest ? 'Return to Welcome' : 'Sign Out'}
        destructive={!player?.isGuest}
        onConfirm={handleLogoutConfirm}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    </AppShell>
  );
};

const AppWithClerk: React.FC = () => {
  const { isLoaded, user } = useUser();
  const { getToken } = useAuth();
  const { signOut } = useClerk();
  const [screen, setScreen] = useState<ScreenId>('loading');
  const [authReady, setAuthReady] = useState(false);
  const [player, setPlayer] = useState<Player | null>(null);

  useEffect(() => {
    registerClerkTokenGetter(() => getToken());
    return () => registerClerkTokenGetter(null);
  }, [getToken]);

  useEffect(() => {
    if (!isLoaded) return;
    let active = true;

    const syncSession = async () => {
      try {
        if (user) {
          const loaded = await loadOrCreateClerkProfile({
            id: user.id,
            username: user.username,
            firstName: user.firstName,
            fullName: user.fullName,
            primaryEmailAddress: user.primaryEmailAddress,
          });
          if (!active) return;
          setPlayer(loaded);
          setScreen((prev) =>
            prev === 'loading' || prev === 'welcome' || prev === 'auth' ? 'menu' : prev
          );
        } else {
          const wantsAuthRoute =
            /^\/(login|sign-in|sign-up)/i.test(window.location.pathname) ||
            /#\/?(sign-in|sign-up)/i.test(window.location.hash);

          if (wantsAuthRoute) {
            const guest = loadGuestProfile();
            if (!active) return;
            setPlayer(guest);
            setScreen('auth');
            return;
          }

          const guest = loadGuestProfile();
          if (!active) return;
          if (guest) {
            setPlayer(guest);
            setScreen((prev) => (prev === 'loading' ? 'menu' : prev));
          } else {
            setPlayer(null);
            setScreen((prev) => (prev === 'loading' ? 'auth' : prev));
          }
        }
      } catch (err) {
        console.error('Clerk session sync fallback to guest:', err);
        if (!active) return;
        const guest = loadGuestProfile();
        setPlayer(guest);
        setScreen(guest ? 'menu' : 'welcome');
      } finally {
        if (active) setAuthReady(true);
      }
    };

    void syncSession();
    return () => {
      active = false;
    };
  }, [isLoaded, user]);

  const handleClerkSignOut = useCallback(async () => {
    await signOut();
  }, [signOut]);

  return (
    <AppContent
      clerkEnabled={true}
      authReady={authReady}
      player={player}
      setPlayer={setPlayer}
      screen={screen}
      setScreen={setScreen}
      onSignOutClerk={handleClerkSignOut}
    />
  );
};

const AppWithoutClerk: React.FC = () => {
  const [screen, setScreen] = useState<ScreenId>('loading');
  const [authReady, setAuthReady] = useState(false);
  const [player, setPlayer] = useState<Player | null>(null);

  useEffect(() => {
    registerClerkTokenGetter(null);
    const guest = loadGuestProfile();
    if (guest) {
      setPlayer(guest);
      setScreen('menu');
    } else {
      setPlayer(null);
      setScreen('welcome');
    }
    setAuthReady(true);
  }, []);

  return (
    <AppContent
      clerkEnabled={false}
      authReady={authReady}
      player={player}
      setPlayer={setPlayer}
      screen={screen}
      setScreen={setScreen}
    />
  );
};

export default function App({ clerkEnabled = false }: AppProps) {
  return clerkEnabled ? <AppWithClerk /> : <AppWithoutClerk />;
}
