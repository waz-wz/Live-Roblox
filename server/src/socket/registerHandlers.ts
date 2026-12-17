import type { Server } from 'socket.io';
import { tiktokConnector } from '../services/tiktokConnectorService.js';
import {
  canSocketDriveTurnLifecycle,
  configureGameBroadcaster,
  getState,
  handleBouquetAck,
  handleChaosFinished,
  handleControlClear,
  handleControlSkip,
  handleHrdBreakFinished,
  handleIncomingFollow,
  handleIncomingLikes,
  handleSetInputMode,
  handleSetLikeTarget,
  handleSimComment,
  handleSimGift,
  handleSimOutcome,
  handleSpillAibFinished,
  handleSpillTriggerEject,
  handleTriggerChaos,
  handleTriggerHrdBreak,
  handleTriggerHrdRage,
  handleTurnFinished,
  handleTurnTriggerOutcome,
  registerClientSocket,
  setClientSocketAudioUnlocked,
  unregisterClientSocket,
  updateConnectorStatus,
} from '../state/gameState.js';
import type {
  BouquetAckPayload,
  ChaosAckPayload,
  ClientAudioStatusPayload,
  ConnectDirectTikTokPayload,
  ConnectTikFinityPayload,
  HrdBreakAckPayload,
  SetInputModePayload,
  SetLikeTargetPayload,
  SimCommentPayload,
  SimFollowPayload,
  SimGiftPayload,
  SimLikePayload,
  SimOutcomePayload,
  SpillAckPayload,
  TriggerChaosPayload,
  TurnAckPayload,
} from '../types/game.js';

export function registerSocketHandlers(io: Server): void {
  configureGameBroadcaster({
    broadcastState: (nextState) => {
      io.emit('state:sync', nextState);
    },
    emitTurnPlay: (turnPayload) => {
      io.emit('turn:play', turnPayload);
    },
    emitTurnAbort: (reason) => {
      io.emit('turn:abort', { reason });
    },
    emitHrdBreakStart: (payload) => {
      io.emit('hrd_break:start', payload);
    },
    emitHrdBreakShorten: (payload) => {
      io.emit('hrd_break:shorten', payload);
    },
    emitHrdBreakAbort: (reason) => {
      io.emit('hrd_break:abort', { reason });
    },
    emitChaosPlay: (payload) => {
      io.emit('chaos:play', payload);
    },
    emitChaosAbort: (reason) => {
      io.emit('chaos:abort', { reason });
    },
    emitFollowNew: (payload) => {
      io.emit('follow:new', payload);
    },
    emitSpillQueued: (payload) => {
      io.emit('spill:queued', payload);
    },
    emitSpillPlay: (payload) => {
      io.emit('spill:play', payload);
    },
    emitBouquetQueued: (payload) => {
      io.emit('bouquet:queued', payload);
    },
    emitBouquetPlay: (payload) => {
      io.emit('bouquet:play', payload);
    },
  });

  tiktokConnector.configure({
    onChat: (chat) => {
      const pic = chat.profilePictureUrl ?? chat.avatarUrl;
      handleSimComment(
        {
          username: chat.username,
          comment: chat.comment,
          avatarUrl: pic,
          profilePictureUrl: pic,
        },
        'live'
      );
    },
    onGift: (gift) => {
      const pic = gift.profilePictureUrl ?? gift.avatarUrl;
      handleSimGift(
        {
          username: gift.username,
          giftName: gift.giftName,
          coins: gift.coins,
          avatarUrl: pic,
          profilePictureUrl: pic,
        },
        'live'
      );
    },
    onLike: (like) => {
      handleIncomingLikes(like.deltaLikes, 'live');
    },
    onFollow: (follow) => {
      const pic = follow.profilePictureUrl ?? follow.avatarUrl;
      handleIncomingFollow(
        {
          username: follow.username,
          avatarUrl: pic,
          profilePictureUrl: pic,
        },
        'live'
      );
    },
    onStatusChange: (status) => {
      updateConnectorStatus(status);
    },
  });

  io.on('connection', (socket) => {
    registerClientSocket(socket.id);
    socket.emit('state:sync', getState());

    socket.on('client:audio_status', (payload: ClientAudioStatusPayload) => {
      setClientSocketAudioUnlocked(socket.id, Boolean(payload?.unlocked));
    });

    socket.on('sim:comment', (payload: SimCommentPayload) => {
      handleSimComment(payload, 'simulator');
    });

    socket.on('sim:gift', (payload: SimGiftPayload) => {
      handleSimGift(payload, 'simulator');
    });

    socket.on('sim:outcome', (payload: SimOutcomePayload) => {
      handleSimOutcome(payload);
    });

    socket.on('sim:like', (payload: SimLikePayload) => {
      handleIncomingLikes(payload?.count ?? 0, 'simulator');
    });

    socket.on('sim:follow', (payload: SimFollowPayload) => {
      handleIncomingFollow(payload ?? {}, 'simulator');
    });

    socket.on('control:set_like_target', (payload: SetLikeTargetPayload) => {
      handleSetLikeTarget(payload?.target);
    });

    socket.on('control:trigger_chaos', (payload: TriggerChaosPayload) => {
      if (payload?.type) {
        handleTriggerChaos(payload.type);
      }
    });

    socket.on('chaos:completed', (payload: ChaosAckPayload) => {
      if (payload?.chaosId && canSocketDriveTurnLifecycle(socket.id)) {
        handleChaosFinished(payload.chaosId);
      }
    });

    socket.on('control:trigger_bouquet', () => {
      const testSender = [
        'ViewerKacau', 'SaltingLover', 'AnonBuket', 'HRDShyFan',
        'GiftGiver', 'BouquetTest', 'SecretAdmirer', 'MaulidaPutri',
      ][Math.floor(Math.random() * 8)];
      handleSimGift(
        { username: testSender, giftName: 'Buket', giftId: 'bouquet', coins: 1 },
        'simulator'
      );
    });

    socket.on('bouquet:completed', (payload: BouquetAckPayload) => {
      if (payload?.id && canSocketDriveTurnLifecycle(socket.id)) {
        handleBouquetAck(payload);
      }
    });

    socket.on('spill:trigger_eject', (payload: SpillAckPayload) => {
      if (payload?.spillId && canSocketDriveTurnLifecycle(socket.id)) {
        handleSpillTriggerEject(payload.spillId);
      }
    });

    const onSpillDoneAck = (payload: SpillAckPayload) => {
      if (payload?.spillId && canSocketDriveTurnLifecycle(socket.id)) {
        handleSpillAibFinished(payload.spillId);
      }
    };
    socket.on('spill:completed', onSpillDoneAck);
    socket.on('spill_aib:completed', onSpillDoneAck);

    socket.on('sim:hrd_rage', () => {
      handleTriggerHrdRage();
    });

    socket.on('control:test_hrd_break', () => {
      handleTriggerHrdBreak();
    });

    socket.on('hrd_break:finished', (payload: HrdBreakAckPayload) => {
      if (payload?.breakId && canSocketDriveTurnLifecycle(socket.id)) {
        handleHrdBreakFinished(payload.breakId);
      }
    });

    socket.on('turn:trigger_outcome', (payload: TurnAckPayload) => {
      if (payload?.turnId && canSocketDriveTurnLifecycle(socket.id)) {
        handleTurnTriggerOutcome(payload.turnId);
      }
    });

    const onTurnDoneAck = (payload: TurnAckPayload) => {
      if (payload?.turnId && canSocketDriveTurnLifecycle(socket.id)) {
        handleTurnFinished(payload.turnId);
      }
    };

    socket.on('turn:completed', onTurnDoneAck);
    socket.on('turn:finished', onTurnDoneAck);

    socket.on('control:skip', () => {
      handleControlSkip();
    });

    socket.on('control:clear', () => {
      handleControlClear();
    });

    socket.on('control:set_input_mode', (payload: SetInputModePayload) => {
      handleSetInputMode(payload?.mode);
    });

    socket.on('control:connect_tikfinity', (payload: ConnectTikFinityPayload) => {
      handleSetInputMode('TIKFINITY_WS');
      void tiktokConnector.connectTikFinity(payload?.url || 'ws://localhost:21213');
    });

    socket.on(
      'control:connect_direct_tiktok',
      (payload: ConnectDirectTikTokPayload) => {
        handleSetInputMode('DIRECT_TIKTOK');
        void tiktokConnector.connectDirectTikTok(payload?.username || '');
      }
    );

    socket.on('control:disconnect_connector', () => {
      const currentMode = getState().inputMode;
      void tiktokConnector.disconnectAll(
        currentMode,
        'Koneksi live diputus oleh operator.'
      );
    });

    socket.on('disconnect', () => {
      unregisterClientSocket(socket.id);
    });
  });
}
