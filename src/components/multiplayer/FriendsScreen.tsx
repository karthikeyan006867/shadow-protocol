import React, { useEffect, useState } from 'react';
import { Check, Copy, Send, UserPlus, Users } from 'lucide-react';
import {
  acceptFriendRequest,
  fetchFriendships,
  sendFriendRequest,
  sendFriendRoomInvite,
} from '../../services/database/profileService';
import { FriendRelation, Player } from '../../types/game';
import { audioEngine } from '../../utils/audio';

interface FriendsScreenProps {
  player: Player;
  onOpenLogin?: () => void;
  onJoinRoomCode: (code: string) => void;
}

export const FriendsScreen: React.FC<FriendsScreenProps> = ({
  player,
  onOpenLogin,
  onJoinRoomCode,
}) => {
  const [relations, setRelations] = useState<FriendRelation[]>([]);
  const [targetUid, setTargetUid] = useState('');
  const [targetName, setTargetName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const load = async () => {
    if (player.isGuest) return;
    setLoading(true);
    try {
      const list = await fetchFriendships();
      setRelations(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load friends.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [player.uid, player.isGuest]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    audioEngine.playClick();
    setError('');
    try {
      await sendFriendRequest(targetUid, targetName);
      setTargetUid('');
      setTargetName('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send friend request.');
    }
  };

  const copyMyId = () => {
    navigator.clipboard?.writeText(player.uid);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white font-display">Friends & Invitations</h1>
          <p className="text-sm text-slate-400">
            Share your Operative ID to connect and exchange private multiplayer room codes.
          </p>
        </div>

        <button
          onClick={copyMyId}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0e1422] border border-slate-700 text-xs font-mono-tabular text-cyan-300"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'ID Copied' : `Your ID: ${player.uid.slice(0, 12)}...`}
        </button>
      </div>

      {player.isGuest ? (
        <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-slate-300 max-w-2xl">
            Friends & persistent invitations require a signed-in Clerk account. Your single-player
            campaign progress remains safely saved locally.
          </p>
          {onOpenLogin && (
            <button
              onClick={() => {
                audioEngine.playClick();
                onOpenLogin();
              }}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              Sign In with Clerk
            </button>
          )}
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAdd}
            className="lg:col-span-5 bg-[#0e1422] border border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-cyan-400" />
              Add Operative
            </h2>
            {error && <p className="text-xs text-rose-300">{error}</p>}
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300">Friend Operative ID</label>
              <input
                type="text"
                value={targetUid}
                onChange={(e) => setTargetUid(e.target.value)}
                required
                placeholder="Paste friend UID"
                className="w-full px-3 py-2 rounded-lg bg-[#080c14] border border-slate-700 text-sm text-white font-mono-tabular"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300">Display Callsign</label>
              <input
                type="text"
                value={targetName}
                onChange={(e) => setTargetName(e.target.value)}
                required
                placeholder="e.g. Spectre-9"
                className="w-full px-3 py-2 rounded-lg bg-[#080c14] border border-slate-700 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white"
            >
              Send Request
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#0e1422] border border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-cyan-400" />
                Connections
              </h2>
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                maxLength={12}
                placeholder="Room code to send"
                className="px-3 py-1.5 rounded-lg bg-[#080c14] border border-slate-700 text-xs text-white font-mono-tabular uppercase w-40"
              />
            </div>

            {loading ? (
              <p className="text-sm text-slate-400">Loading network...</p>
            ) : relations.length === 0 ? (
              <p className="text-sm text-slate-400">No friend connections yet.</p>
            ) : (
              <div className="space-y-2.5">
                {relations.map((rel) => {
                  const otherName =
                    rel.requesterId === player.uid ? rel.recipientName : rel.requesterName;
                  const incomingPending = rel.status === 'pending' && rel.recipientId === player.uid;
                  return (
                    <div
                      key={rel.id}
                      className="p-3.5 rounded-xl bg-[#080c14] border border-slate-800 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-white">{otherName}</p>
                        <p className="text-xs text-slate-400">
                          {rel.status === 'accepted' ? 'Connected' : incomingPending ? 'Incoming request' : 'Request pending'}
                          {rel.roomInviteCode ? ` · Room Invite: ${rel.roomInviteCode}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {incomingPending && (
                          <button
                            onClick={async () => {
                              await acceptFriendRequest(rel.id);
                              await load();
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                          >
                            Accept
                          </button>
                        )}
                        {rel.status === 'accepted' && inviteCode && (
                          <button
                            onClick={async () => {
                              await sendFriendRoomInvite(rel.id, inviteCode);
                              await load();
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#131b2c] border border-slate-700 text-xs text-cyan-300"
                          >
                            <Send className="w-3 h-3" />
                            Invite
                          </button>
                        )}
                        {rel.roomInviteCode && (
                          <button
                            onClick={() => onJoinRoomCode(rel.roomInviteCode)}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                          >
                            Join {rel.roomInviteCode}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
