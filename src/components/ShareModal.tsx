import React, { useEffect, useState } from 'react';
import {
  X,
  Copy,
  Check,
  Lock,
  Globe,
  Share2,
  Users,
  LogIn,
  RotateCcw,
  LogOut,
  PlusCircle,
  RefreshCw,
  User,
  ShieldAlert,
} from 'lucide-react';
import type { BoardSettings } from '../types';
import { hashPassword } from '../utils/webrtc';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  boardSettings: BoardSettings;
  onUpdateSettings: (settings: Partial<BoardSettings>) => void;
  isInLobby: boolean;
  connectedCount: number;
  connectionStatus: 'disconnected' | 'connecting' | 'connected' | 'host';
  userNick: string;
  onSaveUserNick: (nick: string) => void;
  onJoinRoomByCode: (code: string, password?: string) => void;
  isJoiningLobby?: boolean;
  joinErrorMessage?: string;
  onClearJoinError?: () => void;
  onReconnect: () => void;
  onLeaveLobby: () => void;
  onCreateNewLobby: (nickOverride?: string) => void;
  onHostForceRefresh?: () => void;
  onGuestRequestSync?: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  boardSettings,
  onUpdateSettings,
  isInLobby,
  connectedCount,
  connectionStatus,
  userNick,
  onSaveUserNick,
  onJoinRoomByCode,
  isJoiningLobby = false,
  joinErrorMessage = '',
  onClearJoinError,
  onReconnect,
  onLeaveLobby,
  onCreateNewLobby,
  onHostForceRefresh,
  onGuestRequestSync,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinPasswordInput, setJoinPasswordInput] = useState('');
  const [isProtected, setIsProtected] = useState(boardSettings.isPasswordProtected);
  const [nickInput, setNickInput] = useState(userNick);
  const [isEditingNick, setIsEditingNick] = useState(!userNick);
  const [nickError, setNickError] = useState('');

  useEffect(() => {
    setIsProtected(boardSettings.isPasswordProtected);
  }, [boardSettings.isPasswordProtected, isOpen]);

  useEffect(() => {
    if (isOpen) {
      setNickInput(userNick);
      setIsEditingNick(!userNick);
      setNickError('');
    } else {
      setJoinCodeInput('');
      setJoinPasswordInput('');
    }
  }, [isOpen, userNick]);

  if (!isOpen) return null;

  const isHost = isInLobby && connectionStatus === 'host';
  const currentUrl = window.location.href;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(currentUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(boardSettings.roomCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleToggleProtection = (checked: boolean) => {
    setIsProtected(checked);
    if (!checked) {
      setPasswordInput('');
      onUpdateSettings({
        isPasswordProtected: false,
        passwordHash: undefined,
      });
    }
  };

  const handleSaveProtection = async () => {
    if (!isHost) return;
    if (isProtected) {
      if (!passwordInput.trim() && !boardSettings.passwordHash) {
        alert('Podaj hasło, aby zabezpieczyć tablicę!');
        return;
      }

      let hash = boardSettings.passwordHash;
      if (passwordInput.trim()) {
        hash = await hashPassword(passwordInput.trim());
      }

      onUpdateSettings({
        isPasswordProtected: true,
        passwordHash: hash,
      });
    } else {
      onUpdateSettings({
        isPasswordProtected: false,
        passwordHash: undefined,
      });
    }
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (joinCodeInput.trim() && !isJoiningLobby) {
      onJoinRoomByCode(joinCodeInput.trim().toUpperCase(), joinPasswordInput.trim() || undefined);
    }
  };

  const handleSaveNickOnly = () => {
    const cleaned = nickInput.trim().slice(0, 24);
    if (cleaned.length < 2) {
      setNickError('Nick musi mieć minimum 2 znaki.');
      return;
    }
    onSaveUserNick(cleaned);
    setNickInput(cleaned);
    setIsEditingNick(false);
    setNickError('');
  };

  const handleCreateLobbyClick = () => {
    const effective = (isEditingNick || !userNick ? nickInput : userNick).trim().slice(0, 24);
    if (effective.length < 2) {
      setNickError('Wpisz swój nick (minimum 2 znaki), aby utworzyć lobby jako host.');
      setIsEditingNick(true);
      return;
    }
    setNickError('');
    setIsEditingNick(false);
    onCreateNewLobby(effective);
  };

  const renderJoinForm = (label: string, marginBottom: number) => (
    <form onSubmit={handleJoinByCode} style={{ marginBottom }}>
      <label style={{ fontSize: 12, fontWeight: 500, color: '#cbd5e1', display: 'block', marginBottom: 6 }}>
        {label}
      </label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <input
          type="text"
          placeholder="Kod pokoju, np. A7X92B"
          maxLength={8}
          value={joinCodeInput}
          onChange={(e) => {
            setJoinCodeInput(e.target.value.toUpperCase());
            if (joinErrorMessage) onClearJoinError?.();
          }}
          style={{
            width: '100%',
            background: '#0f172a',
            border: '1px solid rgba(255,255,255,0.15)',
            borderRadius: 10,
            padding: '8px 12px',
            color: '#38bdf8',
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: 2,
            outline: 'none',
            textTransform: 'uppercase',
          }}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: '#0f172a',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: 10,
              padding: '0 10px',
            }}
          >
            <Lock size={14} color="#94a3b8" style={{ flexShrink: 0 }} />
            <input
              type="password"
              placeholder="Hasło (jeśli lobby prywatne)"
              value={joinPasswordInput}
              onChange={(e) => {
                setJoinPasswordInput(e.target.value);
                if (joinErrorMessage) onClearJoinError?.();
              }}
              style={{
                width: '100%',
                background: 'transparent',
                border: 'none',
                padding: '8px 0',
                color: '#f8fafc',
                fontSize: 13,
                outline: 'none',
              }}
            />
          </div>
          <button
            type="submit"
            className="glass-btn"
            disabled={!joinCodeInput.trim() || isJoiningLobby}
            style={{
              padding: '8px 16px',
              borderRadius: 10,
              background: joinCodeInput.trim() && !isJoiningLobby ? '#38bdf8' : '#334155',
              color: joinCodeInput.trim() && !isJoiningLobby ? '#0f172a' : '#94a3b8',
              fontSize: 13,
              fontWeight: 600,
              gap: 6,
              flexShrink: 0,
            }}
          >
            <LogIn size={15} />
            <span>{isJoiningLobby ? 'Łączenie...' : 'Dołącz'}</span>
          </button>
        </div>
      </div>

      {joinErrorMessage && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginTop: 8,
            padding: '8px 10px',
            borderRadius: 10,
            background: 'rgba(239, 68, 68, 0.14)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#fca5a5',
            fontSize: 12,
            lineHeight: 1.35,
          }}
        >
          <ShieldAlert size={15} style={{ flexShrink: 0 }} />
          <span>{joinErrorMessage}</span>
        </div>
      )}
    </form>
  );

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="glass-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 480,
          maxHeight: '90vh',
          overflowY: 'auto',
          borderRadius: 20,
          padding: 24,
          background: '#1e293b',
          color: '#f8fafc',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'rgba(56, 189, 248, 0.15)',
                color: '#38bdf8',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Share2 size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
                Lobby i Pokoje
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, marginTop: 2 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    backgroundColor: !isInLobby
                      ? '#94a3b8'
                      : connectionStatus === 'connected' || connectionStatus === 'host'
                      ? '#22c55e'
                      : connectionStatus === 'connecting'
                      ? '#fbbf24'
                      : '#ef4444',
                  }}
                />
                <span style={{ color: '#94a3b8' }}>
                  {!isInLobby
                    ? 'Tryb Solo (nie jesteś w żadnym lobby)'
                    : isHost
                    ? `Lobby aktywne • Host: ${userNick || 'Użytkownik'}`
                    : connectionStatus === 'connected'
                    ? 'Połączono z lobby (Uczestnik)'
                    : connectionStatus === 'connecting'
                    ? 'Łączenie...'
                    : 'Rozłączono'}
                </span>
                {isInLobby && connectionStatus === 'disconnected' && (
                  <button
                    onClick={onReconnect}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#38bdf8',
                      cursor: 'pointer',
                      fontSize: 12,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      marginLeft: 6,
                    }}
                  >
                    <RotateCcw size={12} /> Połącz ponownie
                  </button>
                )}
              </div>
            </div>
          </div>
          <button
            className="glass-btn"
            onClick={onClose}
            style={{ width: 32, height: 32, borderRadius: '50%' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* TRYB A: UCZESTNIK W LOBBY (tylko kod/link, liczba osób i synchronizacja) */}
        {isInLobby && !isHost && (
          <>
            <div
              style={{
                background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.12), rgba(129, 140, 248, 0.12))',
                border: '1px solid rgba(56, 189, 248, 0.3)',
                borderRadius: 14,
                padding: '14px 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 14,
              }}
            >
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 1 }}>
                  Aktualny Kod Pokoju
                </div>
                <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: 4, color: '#38bdf8' }}>
                  {boardSettings.roomCode}
                </div>
              </div>
              <button
                className="glass-btn"
                onClick={handleCopyCode}
                style={{
                  padding: '8px 16px',
                  borderRadius: 10,
                  background: copiedCode ? '#22c55e' : '#0284c7',
                  color: 'white',
                  fontSize: 13,
                  fontWeight: 600,
                  gap: 6,
                }}
              >
                {copiedCode ? <Check size={16} /> : <Copy size={16} />}
                <span>{copiedCode ? 'Skopiowano!' : 'Kopiuj kod'}</span>
              </button>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 12, fontWeight: 500, color: '#cbd5e1', display: 'block', marginBottom: 6 }}>
                Link do lobby:
              </label>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  background: '#0f172a',
                  padding: '7px 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                <input
                  type="text"
                  readOnly
                  value={currentUrl}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#94a3b8',
                    fontSize: 12,
                    width: '100%',
                    outline: 'none',
                  }}
                />
                <button
                  className="glass-btn"
                  onClick={handleCopyLink}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 8,
                    background: copiedLink ? '#22c55e' : '#334155',
                    color: '#ffffff',
                    fontWeight: 500,
                    fontSize: 12,
                    gap: 5,
                    flexShrink: 0,
                  }}
                >
                  {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedLink ? 'Skopiowano!' : 'Kopiuj link'}</span>
                </button>
              </div>
            </div>

            {onGuestRequestSync && (
              <div
                style={{
                  background: 'rgba(56, 189, 248, 0.08)',
                  border: '1px solid rgba(56, 189, 248, 0.28)',
                  borderRadius: 12,
                  padding: '12px 14px',
                  marginBottom: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#38bdf8', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <RefreshCw size={14} /> Synchronizacja tablicy
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2, lineHeight: 1.35 }}>
                    Nie widzisz części rysunków lub zdjęć? Kliknij, aby pobrać aktualny stan tablicy z lobby.
                  </div>
                </div>
                <button
                  className="glass-btn"
                  onClick={onGuestRequestSync}
                  style={{
                    padding: '8px 12px',
                    background: 'rgba(56, 189, 248, 0.2)',
                    color: '#38bdf8',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    borderRadius: 9,
                    fontSize: 12,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  Synchronizuj
                </button>
              </div>
            )}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'rgba(15, 23, 42, 0.55)',
                padding: '10px 14px',
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.08)',
                fontSize: 13,
                color: '#cbd5e1',
                marginBottom: 14,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Users size={16} color="#38bdf8" />
                <span>Osób w pokoju: <strong style={{ color: '#f8fafc' }}>{connectedCount}</strong></span>
              </div>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>Ustawienia lobby zmienia tylko Host</span>
            </div>

            <button
              className="glass-btn"
              onClick={onLeaveLobby}
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: 10,
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#fca5a5',
                fontSize: 13,
                fontWeight: 600,
                gap: 6,
              }}
            >
              <LogOut size={15} />
              <span>Opuść lobby (tryb Solo)</span>
            </button>
          </>
        )}

        {/* TRYB B: HOST W LOBBY (pełne zarządzanie pokojem i ustawieniami) */}
        {isInLobby && isHost && (
          <>
            <div
              style={{
                background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.12), rgba(129, 140, 248, 0.12))',
                border: '1px solid rgba(56, 189, 248, 0.3)',
                borderRadius: 14,
                padding: '14px 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 1 }}>
                  Aktualny Kod Pokoju
                </div>
                <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: 4, color: '#38bdf8' }}>
                  {boardSettings.roomCode}
                </div>
              </div>
              <button
                className="glass-btn"
                onClick={handleCopyCode}
                style={{
                  padding: '8px 16px',
                  borderRadius: 10,
                  background: copiedCode ? '#22c55e' : '#0284c7',
                  color: 'white',
                  fontSize: 13,
                  fontWeight: 600,
                  gap: 6,
                }}
              >
                {copiedCode ? <Check size={16} /> : <Copy size={16} />}
                <span>{copiedCode ? 'Skopiowano!' : 'Kopiuj kod'}</span>
              </button>
            </div>

            {onHostForceRefresh && (
              <div
                style={{
                  background: 'rgba(234, 179, 8, 0.08)',
                  border: '1px solid rgba(250, 204, 21, 0.28)',
                  borderRadius: 12,
                  padding: '12px 14px',
                  marginBottom: 16,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#facc15', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <RefreshCw size={14} /> Odświeżenie tablicy (Host)
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2, lineHeight: 1.35 }}>
                    W razie błędu, rozsynchronizowania lub niewidocznych linii/obrazków, kliknij ten przycisk, aby zsynchronizować i odświeżyć całą tablicę u wszystkich uczestników.
                  </div>
                </div>
                <button
                  className="glass-btn"
                  onClick={onHostForceRefresh}
                  style={{
                    padding: '8px 12px',
                    background: 'rgba(234, 179, 8, 0.2)',
                    color: '#facc15',
                    border: '1px solid rgba(250, 204, 21, 0.45)',
                    borderRadius: 9,
                    fontSize: 11,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  Odśwież wszystko
                </button>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
              <button
                className="glass-btn"
                onClick={handleCreateLobbyClick}
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: 'rgba(56, 189, 248, 0.15)',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  color: '#38bdf8',
                  fontSize: 12,
                  fontWeight: 600,
                  gap: 6,
                }}
              >
                <PlusCircle size={15} />
                <span>Nowe lobby (kod)</span>
              </button>

              <button
                className="glass-btn"
                onClick={onLeaveLobby}
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: 'rgba(239, 68, 68, 0.15)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  color: '#fca5a5',
                  fontSize: 12,
                  fontWeight: 600,
                  gap: 6,
                }}
              >
                <LogOut size={15} />
                <span>Opuść lobby (Solo)</span>
              </button>
            </div>

            {renderJoinForm('Dołącz do innego lobby przez kod:', 16)}

            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 12, fontWeight: 500, color: '#cbd5e1', display: 'block', marginBottom: 6 }}>
                Lub bezpośredni link:
              </label>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  background: '#0f172a',
                  padding: '7px 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                <input
                  type="text"
                  readOnly
                  value={currentUrl}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#94a3b8',
                    fontSize: 12,
                    width: '100%',
                    outline: 'none',
                  }}
                />
                <button
                  className="glass-btn"
                  onClick={handleCopyLink}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 8,
                    background: copiedLink ? '#22c55e' : '#334155',
                    color: '#ffffff',
                    fontWeight: 500,
                    fontSize: 12,
                    gap: 5,
                    flexShrink: 0,
                  }}
                >
                  {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedLink ? 'Skopiowano!' : 'Kopiuj link'}</span>
                </button>
              </div>
            </div>

            <div
              style={{
                background: 'rgba(15, 23, 42, 0.6)',
                padding: 12,
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.08)',
                marginBottom: 14,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {isProtected ? <Lock size={16} color="#fbbf24" /> : <Globe size={16} color="#4ade80" />}
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                      Status: {isProtected ? 'Dostęp za hasłem' : 'Publiczny'}
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>
                      {isProtected ? 'Wymaga wpisania hasła' : 'Każdy z kodem może dołączyć'}
                    </div>
                  </div>
                </div>

                <label style={{ position: 'relative', display: 'inline-block', width: 40, height: 22, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={isProtected}
                    onChange={(e) => handleToggleProtection(e.target.checked)}
                    style={{ opacity: 0, width: 0, height: 0 }}
                  />
                  <span
                    style={{
                      position: 'absolute',
                      inset: 0,
                      backgroundColor: isProtected ? '#38bdf8' : '#334155',
                      borderRadius: 22,
                      transition: '0.2s',
                    }}
                  >
                    <span
                      style={{
                        position: 'absolute',
                        height: 16,
                        width: 16,
                        left: isProtected ? 21 : 3,
                        bottom: 3,
                        backgroundColor: 'white',
                        borderRadius: '50%',
                        transition: '0.2s',
                      }}
                    />
                  </span>
                </label>
              </div>

              {isProtected && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="password"
                      placeholder={boardSettings.passwordHash ? '••••••••' : 'Wpisz hasło...'}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      style={{
                        flex: 1,
                        background: '#0f172a',
                        border: '1px solid rgba(255,255,255,0.15)',
                        borderRadius: 8,
                        padding: '6px 10px',
                        color: 'white',
                        fontSize: 13,
                        outline: 'none',
                      }}
                    />
                    <button
                      className="glass-btn"
                      onClick={handleSaveProtection}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 8,
                        background: '#0284c7',
                        color: 'white',
                        fontSize: 12,
                        fontWeight: 500,
                      }}
                    >
                      Zapisz
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: '#94a3b8' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Users size={15} color="#38bdf8" />
                <span>Osób w pokoju: <strong>{connectedCount}</strong></span>
              </div>
              <div>Działa na iOS, Android & PC</div>
            </div>
          </>
        )}

        {/* TRYB C: SOLO (tworzenie lobby z zapisanym nickiem hosta lub dołączenie przez kod) */}
        {!isInLobby && (
          <>
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.55)',
                border: '1px solid rgba(56, 189, 248, 0.25)',
                borderRadius: 14,
                padding: 14,
                marginBottom: 16,
              }}
            >
              {!userNick || isEditingNick ? (
                <div style={{ marginBottom: 12 }}>
                  <label
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: '#cbd5e1',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      marginBottom: 6,
                    }}
                  >
                    <User size={14} color="#38bdf8" />
                    <span>Twój nick hosta (zapisze się na stałe na urządzeniu):</span>
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      maxLength={24}
                      placeholder="np. Tomek, Kasia..."
                      value={nickInput}
                      onChange={(e) => {
                        setNickInput(e.target.value);
                        if (nickError) setNickError('');
                      }}
                      style={{
                        flex: 1,
                        background: '#0f172a',
                        border: nickError ? '1px solid #f87171' : '1px solid rgba(255,255,255,0.18)',
                        borderRadius: 10,
                        padding: '8px 12px',
                        color: '#f8fafc',
                        fontSize: 14,
                        fontWeight: 600,
                        outline: 'none',
                      }}
                    />
                    {userNick && (
                      <button
                        type="button"
                        className="glass-btn"
                        onClick={handleSaveNickOnly}
                        style={{
                          padding: '8px 12px',
                          borderRadius: 10,
                          background: '#0284c7',
                          color: '#ffffff',
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        Zapisz
                      </button>
                    )}
                  </div>
                  {nickError && (
                    <div style={{ fontSize: 11, color: '#fca5a5', marginTop: 5 }}>{nickError}</div>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 12,
                    background: 'rgba(56, 189, 248, 0.08)',
                    border: '1px solid rgba(56, 189, 248, 0.2)',
                    borderRadius: 10,
                    padding: '8px 12px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, color: '#cbd5e1' }}>
                    <User size={15} color="#38bdf8" />
                    <span>Nick hosta: <strong style={{ color: '#f8fafc' }}>{userNick}</strong></span>
                  </div>
                  <button
                    type="button"
                    className="glass-btn"
                    onClick={() => {
                      setNickInput(userNick);
                      setIsEditingNick(true);
                      setNickError('');
                    }}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 8,
                      fontSize: 11,
                      fontWeight: 600,
                      color: '#38bdf8',
                    }}
                  >
                    Zmień
                  </button>
                </div>
              )}

              <button
                className="glass-btn"
                onClick={handleCreateLobbyClick}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: 12,
                  background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.24), rgba(129, 140, 248, 0.24))',
                  border: '1px solid rgba(56, 189, 248, 0.5)',
                  color: '#38bdf8',
                  fontSize: 14,
                  fontWeight: 700,
                  gap: 8,
                }}
              >
                <PlusCircle size={18} />
                <span>Utwórz nowe lobby</span>
              </button>
            </div>

            {renderJoinForm('Dołącz do lobby przez kod:', 6)}
          </>
        )}
      </div>
    </div>
  );
};
