'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Download, Music, Video, Loader2, CheckCircle, AlertCircle, ExternalLink } from 'lucide-react';

interface VideoInfo {
  title: string;
  thumbnail: string;
  duration: string;
  author: string;
}

export default function Home() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const validateUrl = (url: string) => {
    const youtubeRegex = /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+/;
    return youtubeRegex.test(url);
  };

  const fetchVideoInfo = async () => {
    if (!url.trim()) {
      setError('Please enter a YouTube URL');
      return;
    }

    if (!validateUrl(url)) {
      setError('Please enter a valid YouTube URL');
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');
    setVideoInfo(null);

    try {
      const response = await fetch(`/api/download?url=${encodeURIComponent(url)}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch video info');
      }

      setVideoInfo(data);
      setSuccess('Video info loaded successfully!');
    } catch (err: any) {
      setError(err.message || 'Failed to fetch video info');
    } finally {
      setLoading(false);
    }
  };

  const downloadVideo = async (format: 'mp3' | 'mp4') => {
    if (!url.trim()) {
      setError('Please enter a YouTube URL');
      return;
    }

    setDownloading(format);
    setError('');
    setSuccess('');

    try {
      const response = await fetch('/api/download', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url, format }),
      });

      if (!response.ok) {
        // Try to parse error message from JSON response
        let errorMessage = 'Download failed';
        try {
          const data = await response.json();
          errorMessage = data.error || errorMessage;
        } catch {
          // If response is not JSON, use status text
          errorMessage = response.statusText || `Server returned error ${response.status}`;
        }
        throw new Error(errorMessage);
      }

      // Check content type to ensure we got the right response
      const contentType = response.headers.get('Content-Type');
      if (contentType && !contentType.includes(format === 'mp4' ? 'video' : 'audio')) {
        // Might be an error response
        try {
          const data = await response.json();
          throw new Error(data.error || 'Unexpected response from server');
        } catch {
          // Not JSON, continue with download
        }
      }

      // Get filename from Content-Disposition header or use default
      const contentDisposition = response.headers.get('Content-Disposition');
      let filename = `download.${format}`;
      if (contentDisposition) {
        const filenameMatch = contentDisposition.match(/filename="(.+)"/);
        if (filenameMatch) {
          filename = filenameMatch[1];
        }
      }

      // Create blob and download
      const blob = await response.blob();
      
      // Check if blob is actually an error (small size might indicate error JSON)
      if (blob.size < 1000 && contentType?.includes('application/json')) {
        const text = await blob.text();
        try {
          const data = JSON.parse(text);
          throw new Error(data.error || 'Download failed');
        } catch {
          // Not JSON, continue
        }
      }
      
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);

      setSuccess(`${format.toUpperCase()} downloaded successfully!`);
    } catch (err: any) {
      const errorMessage = err.message || 'Download failed';
      setError(errorMessage);
      console.error('Download error:', err);
    } finally {
      setDownloading(null);
    }
  };

  const formatDuration = (seconds: string) => {
    const sec = parseInt(seconds);
    const mins = Math.floor(sec / 60);
    const secs = sec % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen bg-black">
      <div className="container mx-auto px-4 py-12">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="max-w-4xl mx-auto"
        >
          {/* Header */}
          <div className="text-center mb-8 md:mb-12">
            <motion.h1
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2 }}
              className="text-4xl sm:text-5xl md:text-6xl font-bold text-white mb-3 md:mb-4 px-2"
            >
              YouTube Downloader
            </motion.h1>
            <p className="text-base sm:text-lg md:text-xl text-gray-400 px-4">
              Download videos and music from YouTube in MP4 and MP3 formats
            </p>
          </div>

          {/* Input Section */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="bg-gray-900/80 backdrop-blur-lg rounded-2xl p-4 sm:p-6 md:p-8 shadow-2xl mb-6 md:mb-8 border border-gray-800"
          >
            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && fetchVideoInfo()}
                placeholder="Paste YouTube URL here..."
                className="flex-1 px-4 sm:px-6 py-3 sm:py-4 rounded-xl bg-gray-800/50 text-white placeholder-gray-500 border border-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-600 focus:border-gray-600 text-base sm:text-lg"
              />
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={fetchVideoInfo}
                disabled={loading}
                className="px-6 sm:px-8 py-3 sm:py-4 bg-gray-800 hover:bg-gray-700 text-white rounded-xl font-semibold text-base sm:text-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 border border-gray-700 whitespace-nowrap"
              >
                {loading ? (
                  <>
                    <Loader2 className="animate-spin" size={20} />
                    <span className="hidden sm:inline">Loading...</span>
                    <span className="sm:hidden">Load</span>
                  </>
                ) : (
                  <>
                    <Download size={20} />
                    <span className="hidden sm:inline">Get Info</span>
                    <span className="sm:hidden">Info</span>
                  </>
                )}
              </motion.button>
            </div>
          </motion.div>

          {/* Error Message */}
          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="mb-4 md:mb-6 bg-red-900/30 border border-red-800/50 rounded-xl p-3 sm:p-4 flex items-start gap-3 text-red-300 text-sm sm:text-base"
              >
                <AlertCircle size={20} className="flex-shrink-0 mt-0.5" />
                <span className="break-words">{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Success Message */}
          <AnimatePresence>
            {success && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="mb-4 md:mb-6 bg-green-900/30 border border-green-800/50 rounded-xl p-3 sm:p-4 flex items-center gap-3 text-green-300 text-sm sm:text-base"
              >
                <CheckCircle size={20} className="flex-shrink-0" />
                <span>{success}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Video Info Card */}
          <AnimatePresence>
            {videoInfo && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="bg-gray-900/80 backdrop-blur-lg rounded-2xl p-4 sm:p-6 md:p-8 shadow-2xl mb-6 md:mb-8 border border-gray-800"
              >
                <div className="flex flex-col md:flex-row gap-4 md:gap-6">
                  <div className="flex-shrink-0 w-full md:w-64 mx-auto md:mx-0">
                    <img
                      src={videoInfo.thumbnail}
                      alt={videoInfo.title}
                      className="w-full h-auto rounded-xl shadow-lg object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h2 className="text-lg sm:text-xl md:text-2xl font-bold text-white mb-2 break-words">
                      {videoInfo.title}
                    </h2>
                    <p className="text-sm sm:text-base text-gray-400 mb-2 md:mb-4 truncate">By {videoInfo.author}</p>
                    <p className="text-sm sm:text-base text-gray-500 mb-4 md:mb-6">
                      Duration: {formatDuration(videoInfo.duration)}
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
                      <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        onClick={() => downloadVideo('mp4')}
                        disabled={downloading !== null}
                        className="flex-1 px-4 sm:px-6 py-3 sm:py-4 bg-gray-800 hover:bg-gray-700 text-white rounded-xl font-semibold text-sm sm:text-base transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 border border-gray-700"
                      >
                        {downloading === 'mp4' ? (
                          <>
                            <Loader2 className="animate-spin" size={18} />
                            <span className="hidden sm:inline">Downloading...</span>
                            <span className="sm:hidden">Loading...</span>
                          </>
                        ) : (
                          <>
                            <Video size={18} />
                            <span className="hidden sm:inline">Download MP4</span>
                            <span className="sm:hidden">MP4</span>
                          </>
                        )}
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        onClick={() => downloadVideo('mp3')}
                        disabled={downloading !== null}
                        className="flex-1 px-4 sm:px-6 py-3 sm:py-4 bg-gray-800 hover:bg-gray-700 text-white rounded-xl font-semibold text-sm sm:text-base transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 border border-gray-700"
                      >
                        {downloading === 'mp3' ? (
                          <>
                            <Loader2 className="animate-spin" size={18} />
                            <span className="hidden sm:inline">Downloading...</span>
                            <span className="sm:hidden">Loading...</span>
                          </>
                        ) : (
                          <>
                            <Music size={18} />
                            <span className="hidden sm:inline">Download MP3</span>
                            <span className="sm:hidden">MP3</span>
                          </>
                        )}
                      </motion.button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Features */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.5 }}
            className="grid sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6 mt-8 md:mt-12"
          >
            <div className="bg-gray-900/80 backdrop-blur-lg rounded-xl p-4 sm:p-6 text-center border border-gray-800">
              <Video className="mx-auto mb-3 sm:mb-4 text-gray-400" size={32} />
              <h3 className="text-lg sm:text-xl font-semibold text-white mb-2">MP4 Video</h3>
              <p className="text-sm sm:text-base text-gray-400">Download high-quality videos</p>
            </div>
            <div className="bg-gray-900/80 backdrop-blur-lg rounded-xl p-4 sm:p-6 text-center border border-gray-800">
              <Music className="mx-auto mb-3 sm:mb-4 text-gray-400" size={32} />
              <h3 className="text-lg sm:text-xl font-semibold text-white mb-2">MP3 Audio</h3>
              <p className="text-sm sm:text-base text-gray-400">Extract audio from videos</p>
            </div>
            <div className="bg-gray-900/80 backdrop-blur-lg rounded-xl p-4 sm:p-6 text-center border border-gray-800 sm:col-span-2 md:col-span-1">
              <Download className="mx-auto mb-3 sm:mb-4 text-gray-400" size={32} />
              <h3 className="text-lg sm:text-xl font-semibold text-white mb-2">Fast & Free</h3>
              <p className="text-sm sm:text-base text-gray-400">Quick downloads, no registration</p>
            </div>
          </motion.div>

          {/* Footer */}
          <motion.footer
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.7 }}
            className="mt-12 md:mt-16 pt-8 border-t border-gray-800"
          >
            <div className="text-center">
              <p className="text-gray-500 text-sm sm:text-base">
                Made by{' '}
                <a
                  href="https://gautammanak.vercel.app/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-gray-300 hover:text-white transition-colors inline-flex items-center gap-1 font-medium"
                >
                  Gautam Manak
                  <ExternalLink size={14} className="inline" />
                </a>
              </p>
            </div>
          </motion.footer>
        </motion.div>
      </div>
    </div>
  );
}
