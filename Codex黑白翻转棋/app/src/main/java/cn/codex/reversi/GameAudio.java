package cn.codex.reversi;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.SoundPool;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import java.io.IOException;

/** Owns the foreground game's music, move effect and single announcement. */
final class GameAudio implements AutoCloseable {
    private static final String TAG = "ReversiAudio";
    private static final float MUSIC_VOLUME = .24f;
    private static final float DUCKED_VOLUME = .08f;
    private final AudioManager manager;
    private final AssetManager assets;
    private final AudioFocusRequest focusRequest;
    private final SoundPool effects;
    private final int moveSample;
    private MediaPlayer music;
    private MediaPlayer voice;
    private Runnable voiceFinished;
    private int moveStream;
    private boolean moveReady;
    private boolean musicReady;
    private boolean musicEnabled;
    private boolean effectsEnabled;
    private boolean foreground;
    private boolean focusRequested;
    private boolean focused;

    GameAudio(Context context) {
        assets = context.getAssets();
        manager = context.getSystemService(AudioManager.class);
        focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(attributes(AudioAttributes.CONTENT_TYPE_MUSIC))
                .setWillPauseWhenDucked(true)
                .setOnAudioFocusChangeListener(this::focusChanged, new Handler(Looper.getMainLooper()))
                .build();
        effects = new SoundPool.Builder().setMaxStreams(1)
                .setAudioAttributes(attributes(AudioAttributes.CONTENT_TYPE_SONIFICATION)).build();
        effects.setOnLoadCompleteListener(this::moveLoaded);
        int sample = 0;
        try (AssetFileDescriptor clip = assets.openFd("audio/flip-piece.ogg")) {
            sample = effects.load(clip, 1);
        } catch (IOException | RuntimeException error) {
            Log.w(TAG, "Unable to load move effect", error);
        }
        moveSample = sample;
    }

    private void moveLoaded(SoundPool pool, int id, int status) {
        if (id == moveSample) moveReady = status == 0;
    }

    private static AudioAttributes attributes(int contentType) {
        return new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME)
                .setContentType(contentType).build();
    }

    void configure(boolean music, boolean sound) {
        musicEnabled = music;
        effectsEnabled = sound;
        if (!sound) stopEffects();
        sync();
    }

    void setForeground(boolean visible) {
        foreground = visible;
        if (!visible) stopEffects();
        sync();
    }

    private void sync() {
        if (foreground && (musicEnabled || effectsEnabled)) {
            if (!focusRequested && manager != null) {
                focused = manager.requestAudioFocus(focusRequest) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
                focusRequested = focused;
            }
        } else {
            abandonFocus();
        }
        syncMusic();
    }

    private void abandonFocus() {
        if (focusRequested) manager.abandonAudioFocusRequest(focusRequest);
        focusRequested = false;
        focused = false;
    }

    private void focusChanged(int change) {
        if (!foreground || !focusRequested) return;
        focused = change == AudioManager.AUDIOFOCUS_GAIN;
        if (!focused) stopEffects();
        if (change == AudioManager.AUDIOFOCUS_LOSS) abandonFocus();
        syncMusic();
    }

    private void syncMusic() {
        boolean play = foreground && focused && musicEnabled;
        if (play && music == null) openMusic();
        if (music == null || !musicReady) return;
        float volume = voice == null ? MUSIC_VOLUME : DUCKED_VOLUME;
        music.setVolume(volume, volume);
        if (play && !music.isPlaying()) music.start();
        if (!play && music.isPlaying()) music.pause();
    }

    private void openMusic() {
        MediaPlayer player = new MediaPlayer();
        try {
            setSource(player, "audio/gymnopedie-no-1.mp3", AudioAttributes.CONTENT_TYPE_MUSIC);
            music = player;
            player.setOnPreparedListener(ready -> {
                if (ready != music) return;
                musicReady = true;
                ready.setLooping(true);
                syncMusic();
            });
            player.setOnErrorListener((failed, kind, extra) -> {
                if (failed == music) releaseMusic();
                return true;
            });
            player.prepareAsync();
        } catch (IOException | RuntimeException error) {
            player.release();
            music = null;
            Log.w(TAG, "Unable to open background music", error);
        }
    }

    void playMove() {
        if (!foreground || !effectsEnabled) return;
        if (!focused) sync();
        if (focused && moveReady) moveStream = effects.play(moveSample, .85f, .85f, 1, 0, 1f);
    }

    void announce(String clip, Runnable finished) {
        if (!foreground || !effectsEnabled || !isAnnouncement(clip)) {
            finished.run();
            return;
        }
        if (!focused) sync();
        if (!focused) {
            finished.run();
            return;
        }
        stopAnnouncement();
        MediaPlayer player = new MediaPlayer();
        try {
            setSource(player, "audio/" + clip + ".wav", AudioAttributes.CONTENT_TYPE_SPEECH);
            voice = player;
            voiceFinished = finished;
            player.setOnPreparedListener(ready -> {
                if (ready != voice) return;
                syncMusic();
                ready.start();
            });
            player.setOnCompletionListener(done -> {
                if (done == voice) stopAnnouncement();
            });
            player.setOnErrorListener((failed, kind, extra) -> {
                if (failed == voice) stopAnnouncement();
                return true;
            });
            player.prepareAsync();
        } catch (IOException | RuntimeException error) {
            player.release();
            voice = null;
            voiceFinished = null;
            restoreMusicVolume();
            finished.run();
            Log.w(TAG, "Unable to open announcement", error);
        }
    }

    private static boolean isAnnouncement(String name) {
        return "start".equals(name) || "black-wins".equals(name) || "white-wins".equals(name) ||
                "black-sweep".equals(name) || "white-sweep".equals(name) || "draw".equals(name) ||
                "black-pass".equals(name) || "white-pass".equals(name);
    }

    private void setSource(MediaPlayer player, String path, int contentType) throws IOException {
        player.setAudioAttributes(attributes(contentType));
        try (AssetFileDescriptor file = assets.openFd(path)) {
            player.setDataSource(file.getFileDescriptor(), file.getStartOffset(), file.getLength());
        }
    }

    private void restoreMusicVolume() {
        if (music != null && musicReady) music.setVolume(MUSIC_VOLUME, MUSIC_VOLUME);
    }

    void stopAnnouncement() {
        if (voice == null) return;
        voice.release();
        voice = null;
        restoreMusicVolume();
        Runnable finished = voiceFinished;
        voiceFinished = null;
        if (finished != null) finished.run();
    }

    private void stopEffects() {
        if (moveStream != 0) effects.stop(moveStream);
        moveStream = 0;
        stopAnnouncement();
    }

    private void releaseMusic() {
        if (music == null) return;
        music.release();
        music = null;
        musicReady = false;
    }

    @Override public void close() {
        setForeground(false);
        releaseMusic();
        effects.release();
    }
}
