import { NextRequest, NextResponse } from 'next/server';
import ytdl from '@distube/ytdl-core';

export const runtime = 'nodejs';
export const maxDuration = 300; // 5 minutes

// Configure ytdl options to avoid bot detection
const ytdlOptions = {
  requestOptions: {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept-Encoding': 'gzip, deflate, br',
      'Referer': 'https://www.youtube.com/',
      'Origin': 'https://www.youtube.com',
      'DNT': '1',
      'Connection': 'keep-alive',
      'Upgrade-Insecure-Requests': '1',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'same-origin',
      'Sec-Fetch-User': '?1',
      'Cache-Control': 'max-age=0',
    },
  },
};

// RapidAPI configuration
const RAPIDAPI_KEY = process.env.RAPIDAPI_KEY || 'cf5c0e8526mshf9862937a0971b1p1b74dfjsn0f328599cc88';
const RAPIDAPI_HOST = 'youtube-mp36.p.rapidapi.com';

// Helper function to extract YouTube video ID from URL
function extractVideoId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/,
    /^([a-zA-Z0-9_-]{11})$/,
  ];
  
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) {
      return match[1];
    }
  }
  return null;
}

// Helper function to validate stream and create response
async function createSafeStreamResponse(stream: any, contentType: string, filename: string): Promise<NextResponse> {
  return new Promise((resolve, reject) => {
    let hasStarted = false;
    let streamError: Error | null = null;
    let timeoutId: NodeJS.Timeout | null = null;

    // Helper to format error message
    const formatErrorMessage = (error: any): string => {
      if (error.statusCode === 403 || error.message?.includes('403') || error.cause?.statusCode === 403) {
        return 'YouTube blocked the request (403). The video may be restricted, age-restricted, or the library needs updating. Please try updating @distube/ytdl-core with "npm install @distube/ytdl-core@latest" or try a different video.';
      } else if (error.statusCode) {
        return `YouTube returned error ${error.statusCode}. Please try again later.`;
      } else if (error.message) {
        return error.message;
      }
      return 'Failed to download stream';
    };

    // Set up error handler FIRST (before any other listeners)
    const errorHandler = (error: any) => {
      console.error('Stream error:', error);
      streamError = error;
      
      // Clear timeout if set
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      
      // If error occurs before streaming starts, reject with JSON error
      if (!hasStarted) {
        reject(new Error(formatErrorMessage(error)));
      }
    };

    // Listen for errors immediately
    stream.on('error', errorHandler);

    // Wait for first chunk to ensure stream is working
    stream.once('data', (chunk: Buffer) => {
      hasStarted = true;
      
      // Clear timeout
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      
      // Remove the error handler that rejects (we'll add a new one for streaming)
      stream.removeListener('error', errorHandler);
      
      // Create ReadableStream that pipes the original stream
      const readableStream = new ReadableStream({
        start(controller) {
          // Enqueue the first chunk we already received
          controller.enqueue(chunk);

          // Continue piping the rest of the stream
          stream.on('data', (chunk: Buffer) => {
            try {
              controller.enqueue(chunk);
            } catch (err) {
              // Controller might be closed if error occurred
            }
          });

          stream.on('end', () => {
            try {
              controller.close();
            } catch (err) {
              // Controller might already be closed
            }
          });

          stream.on('error', (error: any) => {
            console.error('Stream error during download:', error);
            try {
              controller.error(new Error(formatErrorMessage(error)));
            } catch (err) {
              // Controller might already be errored
            }
          });
        },
        cancel() {
          if (stream.destroy) {
            stream.destroy();
          }
        },
      });

      resolve(
        new NextResponse(readableStream, {
          headers: {
            'Content-Type': contentType,
            'Content-Disposition': `attachment; filename="${filename}"`,
          },
        })
      );
    });

    // If stream ends without data (shouldn't happen but handle it)
    stream.once('end', () => {
      if (!hasStarted && !streamError) {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
        reject(new Error('Stream ended without data'));
      }
    });

    // Timeout to catch streams that never start (reduced to 5 seconds for faster error feedback)
    timeoutId = setTimeout(() => {
      if (!hasStarted && !streamError) {
        stream.destroy();
        reject(new Error('Stream timeout - YouTube may be blocking the request. Please try updating @distube/ytdl-core or try a different video.'));
      }
    }, 5000); // 5 second timeout
  });
}

export async function POST(request: NextRequest) {
  try {
    const { url, format } = await request.json();

    if (!url || !format) {
      return NextResponse.json(
        { error: 'URL and format are required' },
        { status: 400 }
      );
    }

    // Extract video ID from URL
    const videoId = extractVideoId(url);
    if (!videoId) {
      return NextResponse.json(
        { error: 'Invalid YouTube URL. Please provide a valid YouTube video URL.' },
        { status: 400 }
      );
    }

    // Get video info for title (still use ytdl for metadata)
    let title = 'video';
    try {
      const info = await ytdl.getInfo(url, ytdlOptions);
      title = info.videoDetails.title.replace(/[^a-z0-9]/gi, '_').substring(0, 100);
    } catch (infoError: any) {
      console.warn('Could not fetch video info, using default title:', infoError);
      // If bot detection error, log it but continue with default title
      if (
        infoError.message?.includes('Sign in to confirm') ||
        infoError.message?.includes('not a bot') ||
        infoError.statusCode === 403
      ) {
        console.error('Bot detection triggered when fetching video title');
      }
    }

    // Call RapidAPI to get download link
    const rapidApiUrl = `https://youtube-mp36.p.rapidapi.com/dl?id=${videoId}`;
    
    try {
      const rapidApiResponse = await fetch(rapidApiUrl, {
        method: 'GET',
        headers: {
          'x-rapidapi-key': RAPIDAPI_KEY,
          'x-rapidapi-host': RAPIDAPI_HOST,
        },
      });

      if (!rapidApiResponse.ok) {
        const errorText = await rapidApiResponse.text();
        console.error('RapidAPI error:', errorText);
        return NextResponse.json(
          { error: `Download service error: ${rapidApiResponse.statusText}. Please try again later.` },
          { status: rapidApiResponse.status }
        );
      }

      const result = await rapidApiResponse.text();
      let downloadUrl: string | null = null;

      // Parse the response - could be JSON or direct download link
      try {
        const jsonResult = JSON.parse(result);
        // Check common response formats
        downloadUrl = jsonResult.link || jsonResult.downloadUrl || jsonResult.url || jsonResult.mp3 || jsonResult.mp4;
        
        // If format is specified in response, use it
        if (format === 'mp3' && jsonResult.mp3) {
          downloadUrl = jsonResult.mp3;
        } else if (format === 'mp4' && jsonResult.mp4) {
          downloadUrl = jsonResult.mp4;
        }
      } catch {
        // If not JSON, might be a direct download URL
        if (result.startsWith('http')) {
          downloadUrl = result.trim();
        }
      }

      if (!downloadUrl) {
        // If no download URL found, the API might return the file directly
        // Check if response is a file
        const contentType = rapidApiResponse.headers.get('content-type');
        if (contentType && (contentType.includes('video') || contentType.includes('audio'))) {
          // Stream the file directly
          const fileExtension = format === 'mp3' ? 'mp3' : 'mp4';
          return new NextResponse(rapidApiResponse.body, {
            headers: {
              'Content-Type': contentType,
              'Content-Disposition': `attachment; filename="${title}.${fileExtension}"`,
            },
          });
        }
        
        return NextResponse.json(
          { error: 'Download link not found in API response. The video may not be available.' },
          { status: 404 }
        );
      }

      // Fetch the actual file from the download URL
      const fileResponse = await fetch(downloadUrl);
      
      if (!fileResponse.ok) {
        return NextResponse.json(
          { error: `Failed to download file: ${fileResponse.statusText}` },
          { status: fileResponse.status }
        );
      }

      // Stream the file to the client
      const fileExtension = format === 'mp3' ? 'mp3' : 'mp4';
      const contentType = format === 'mp3' ? 'audio/mpeg' : 'video/mp4';
      
      return new NextResponse(fileResponse.body, {
        headers: {
          'Content-Type': contentType,
          'Content-Disposition': `attachment; filename="${title}.${fileExtension}"`,
        },
      });

    } catch (rapidApiError: any) {
      console.error('RapidAPI request error:', rapidApiError);
      return NextResponse.json(
        { error: `Failed to connect to download service: ${rapidApiError.message}` },
        { status: 500 }
      );
    }
  } catch (error: any) {
    console.error('Download error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to download video' },
      { status: 500 }
    );
  }
}

// Fallback function to get video info using YouTube oEmbed API
async function getVideoInfoFallback(videoId: string) {
  try {
    const oEmbedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    const response = await fetch(oEmbedUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    if (!response.ok) {
      throw new Error('oEmbed API failed');
    }

    const data = await response.json();
    
    // Extract thumbnail URL from oEmbed HTML or construct it
    const thumbnailUrl = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
    
    return {
      title: data.title || 'Video',
      thumbnail: thumbnailUrl,
      duration: '0', // oEmbed doesn't provide duration, but we return string to match API
      author: data.author_name || 'Unknown',
    };
  } catch (fallbackError) {
    console.error('Fallback oEmbed error:', fallbackError);
    throw fallbackError;
  }
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const url = searchParams.get('url');

    if (!url) {
      return NextResponse.json(
        { error: 'URL is required' },
        { status: 400 }
      );
    }

    // Extract video ID first
    const videoId = extractVideoId(url);
    if (!videoId) {
      return NextResponse.json(
        { error: 'Invalid YouTube URL' },
        { status: 400 }
      );
    }

    // Try to get video info using ytdl first
    try {
      const info = await ytdl.getInfo(url, ytdlOptions);
    
    return NextResponse.json({
      title: info.videoDetails.title,
      thumbnail: info.videoDetails.thumbnails[0]?.url || '',
        duration: String(info.videoDetails.lengthSeconds || '0'),
      author: info.videoDetails.author.name,
    });
    } catch (ytdlError: any) {
      console.error('ytdl.getInfo error:', ytdlError);
      
      // Check for bot detection errors
      const errorMessage = ytdlError.message || ytdlError.toString() || '';
      const isBotDetection = (
        errorMessage.includes('Sign in to confirm') ||
        errorMessage.includes('not a bot') ||
        errorMessage.includes('verify you') ||
        errorMessage.includes('captcha') ||
        ytdlError.statusCode === 403 ||
        ytdlError.cause?.statusCode === 403
      );

      // Try fallback method using oEmbed API
      try {
        console.log('Attempting fallback method using oEmbed API');
        const fallbackInfo = await getVideoInfoFallback(videoId);
        
        return NextResponse.json({
          ...fallbackInfo,
          // Note: duration might be 0, but at least we get title, thumbnail, and author
        });
      } catch (fallbackError: any) {
        console.error('Fallback also failed:', fallbackError);
        
        // If both methods fail, return appropriate error
        if (isBotDetection) {
          return NextResponse.json(
            { 
              error: 'YouTube is blocking automated requests. Please try again later or try a different video.' 
            },
            { status: 403 }
          );
        }
        
        return NextResponse.json(
          { 
            error: `Failed to get video info: ${ytdlError.message || 'Unknown error'}. Please try again later.` 
          },
          { status: 500 }
        );
      }
    }
  } catch (error: any) {
    console.error('Unexpected error in GET handler:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to get video info' },
      { status: 500 }
    );
  }
}

