using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Security;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace TaminNetSyncAgent
{
    internal class AgentConfig
    {
        public int schemaVersion { get; set; }
        public string mode { get; set; }
        public string host { get; set; }
        public int port { get; set; }
        public string username { get; set; }
        public string passwordEnc { get; set; }
        public string passwordIv { get; set; }
        public string remoteDir { get; set; }
        public bool secure { get; set; }
        public string hqNativeBranchCode { get; set; }
    }

    internal class AgentStatus
    {
        public long lastRunAt { get; set; }
        public string status { get; set; }
        public string mode { get; set; }
        public string message { get; set; }
        public int filesCount { get; set; }
    }

    internal static class Program
    {
        private static readonly Regex BranchFileRegex = new Regex(@"^Branch-(\d{4})\.json$", RegexOptions.IgnoreCase);
        private static readonly Regex HostSafeRegex = new Regex(@"^[^\s\0\r\n/\\;@]{1,253}$");
        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 16 * 1024 * 1024 };
        private static string _logPath = "";

        [STAThread]
        private static int Main(string[] args)
        {
            string modeArg = "";
            string dataDirArg = "";
            string logFileArg = "";

            foreach (string raw in args)
            {
                if (raw.StartsWith("--mode=", StringComparison.OrdinalIgnoreCase))
                    modeArg = raw.Substring("--mode=".Length).Trim().ToLowerInvariant();
                else if (raw.StartsWith("--data-dir=", StringComparison.OrdinalIgnoreCase))
                    dataDirArg = raw.Substring("--data-dir=".Length).Trim().Trim('"');
                else if (raw.StartsWith("--log-file=", StringComparison.OrdinalIgnoreCase))
                    logFileArg = raw.Substring("--log-file=".Length).Trim().Trim('"');
            }

            string exeDir = AppDomain.CurrentDomain.BaseDirectory;
            string dataDir = !string.IsNullOrWhiteSpace(dataDirArg) ? dataDirArg : exeDir;
            dataDir = Path.GetFullPath(dataDir);
            _logPath = !string.IsNullOrWhiteSpace(logFileArg) ? logFileArg : Path.Combine(dataDir, "sync-agent.log");

            string configPath = Path.Combine(dataDir, "sync-agent-config.json");
            if (!File.Exists(configPath))
            {
                string msg = "فایل sync-agent-config.json در پوشه دیتابیس یافت نشد. ابتدا تنظیمات FTP را در برنامه دسکتاپ ذخیره کنید.";
                Log("WARN", msg);
                WriteStatus(dataDir, modeArg, "error", msg, 0);
                return 2;
            }

            AgentConfig cfg;
            try
            {
                cfg = Json.Deserialize<AgentConfig>(File.ReadAllText(configPath, Encoding.UTF8));
            }
            catch (Exception ex)
            {
                string msg = "خطا در خواندن فایل sync-agent-config.json: " + ex.Message;
                Log("ERROR", msg);
                WriteStatus(dataDir, modeArg, "error", msg, 0);
                return 3;
            }

            string effectiveMode = (modeArg == "branch" || modeArg == "hq")
                ? modeArg
                : ((cfg.mode ?? "branch").Trim().ToLowerInvariant() == "hq" ? "hq" : "branch");

            if (cfg == null || string.IsNullOrWhiteSpace(cfg.host) || !HostSafeRegex.IsMatch(cfg.host.Trim()))
            {
                string msg = "آدرس سرور FTP در تنظیمات ثبت نشده یا نامعتبر است.";
                Log("WARN", msg);
                WriteStatus(dataDir, effectiveMode, "error", msg, 0);
                return 4;
            }

            string password = "";
            try
            {
                password = DecryptPassword(dataDir, cfg.passwordEnc, cfg.passwordIv);
            }
            catch (Exception ex)
            {
                string msg = "خطا در رمزگشایی رمز عبور FTP (فایل .sync-agent.key را بررسی کنید): " + ex.Message;
                Log("ERROR", msg);
                WriteStatus(dataDir, effectiveMode, "error", msg, 0);
                return 5;
            }

            FileStream lockStream = AcquireLock(dataDir);
            if (lockStream == null)
            {
                string msg = "همگام‌سازی دیگری در حال اجرا است؛ این نوبت به‌صورت ایمن رد شد.";
                Log("INFO", msg);
                WriteStatus(dataDir, effectiveMode, "skipped", msg, 0);
                return 0;
            }

            try
            {
                ServicePointManager.SecurityProtocol =
                    SecurityProtocolType.Tls | (SecurityProtocolType)768 | (SecurityProtocolType)3072;
                if (cfg.secure)
                {
                    ServicePointManager.ServerCertificateValidationCallback =
                        delegate(object s, X509Certificate cert, X509Chain chain, SslPolicyErrors err) { return true; };
                }

                if (effectiveMode == "branch")
                {
                    return RunBranchPush(dataDir, cfg, password);
                }
                else
                {
                    return RunHqPull(dataDir, cfg, password);
                }
            }
            catch (Exception ex)
            {
                string msg = "خطا در ارتباط با سرور FTP: " + ex.Message;
                Log("ERROR", msg);
                WriteStatus(dataDir, effectiveMode, "error", msg, 0);
                return 1;
            }
            finally
            {
                ReleaseLock(dataDir, lockStream);
            }
        }

        private static int RunBranchPush(string dataDir, AgentConfig cfg, string password)
        {
            string outboxDir = Path.Combine(dataDir, "sync-outbox");
            if (!Directory.Exists(outboxDir))
            {
                string msg = "پوشه sync-outbox هنوز ایجاد نشده است (ابتدا برنامه شعبه را یک‌بار باز کنید).";
                Log("INFO", msg);
                WriteStatus(dataDir, "branch", "skipped", msg, 0);
                return 0;
            }

            string[] files = Directory.GetFiles(outboxDir, "Branch-*.json");
            int uploaded = 0;

            string remoteDir = NormalizeRemoteDir(cfg.remoteDir);

            foreach (string fullPath in files)
            {
                string fileName = Path.GetFileName(fullPath);
                if (!BranchFileRegex.IsMatch(fileName)) continue;

                byte[] payload = File.ReadAllBytes(fullPath);
                // Always upload nightly so HQ immediately sees daily liveness for all branches
                UploadFileFtp(cfg, password, remoteDir, fileName, payload);
                uploaded++;
                Log("INFO", string.Format("Uploaded {0} ({1} bytes) [nightly guaranteed sync]", fileName, payload.Length));
            }

            if (uploaded > 0)
            {
                string msg = string.Format("{0} فایل شعبه با موفقیت به FTP استان ارسال شد (ارسال قطعی شبانه).", uploaded);
                WriteStatus(dataDir, "branch", "success", msg, uploaded);
            }
            else
            {
                string msg = "هیچ فایل شعبه‌ای برای ارسال یافت نشد.";
                Log("INFO", msg);
                WriteStatus(dataDir, "branch", "skipped", msg, 0);
            }

            return 0;
        }

        private static int RunHqPull(string dataDir, AgentConfig cfg, string password)
        {
            string inboxDir = Path.Combine(dataDir, "sync-inbox");
            Directory.CreateDirectory(inboxDir);

            string remoteDir = NormalizeRemoteDir(cfg.remoteDir);
            string nativeCode = (cfg.hqNativeBranchCode ?? "").Trim();
            List<string> remoteNames = ListRemoteFilesFtp(cfg, password, remoteDir);

            string remoteTimesPath = Path.Combine(inboxDir, ".remote-times.json");
            Dictionary<string, long> remoteTimes = ReadLongMap(remoteTimesPath);

            int downloaded = 0;
            int refreshedTimestamps = 0;

            foreach (string fileName in remoteNames)
            {
                Match m = BranchFileRegex.Match(fileName);
                if (!m.Success) continue;
                string code = m.Groups[1].Value;
                if (!string.IsNullOrEmpty(nativeCode) && code == nativeCode)
                {
                    continue; // Protect HQ's own native record
                }

                long remoteTs = GetRemoteTimestampMs(cfg, password, remoteDir, fileName);
                if (remoteTs > 0)
                {
                    long prevTs;
                    if (!remoteTimes.TryGetValue(fileName, out prevTs) || remoteTs > prevTs)
                    {
                        remoteTimes[fileName] = remoteTs;
                        refreshedTimestamps++;
                    }
                }

                byte[] bytes = DownloadFileFtp(cfg, password, remoteDir, fileName);
                if (bytes == null || bytes.Length < 10) continue;

                string destPath = Path.Combine(inboxDir, fileName);
                string newHash = ComputeSha256Hex(bytes);
                if (File.Exists(destPath))
                {
                    string existingHash = ComputeSha256Hex(File.ReadAllBytes(destPath));
                    if (string.Equals(existingHash, newHash, StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }
                }

                WriteBytesAtomic(destPath, bytes);
                downloaded++;
                Log("INFO", string.Format("Downloaded {0} ({1} bytes) into sync-inbox", fileName, bytes.Length));
            }

            if (remoteTimes.Count > 0)
            {
                WriteBytesAtomic(remoteTimesPath, Encoding.UTF8.GetBytes(Json.Serialize(remoteTimes)));
            }

            if (downloaded > 0)
            {
                string msg = string.Format("{0} فایل به‌روزشده از شعب دریافت شد و آماده ادغام خودکار در اداره کل است.", downloaded);
                WriteStatus(dataDir, "hq", "success", msg, downloaded);
            }
            else if (refreshedTimestamps > 0)
            {
                string msg = string.Format("اتصال شبانه {0} شعبه تأیید شد (بدون تغییر جدید در رکوردها).", refreshedTimestamps);
                Log("INFO", msg);
                WriteStatus(dataDir, "hq", "success", msg, refreshedTimestamps);
            }
            else
            {
                string msg = "فایل‌های شعب روی FTP بررسی شدند (ارسال جدیدی ثبت نشده بود).";
                Log("INFO", msg);
                WriteStatus(dataDir, "hq", "skipped", msg, 0);
            }

            return 0;
        }

        private static long GetRemoteTimestampMs(AgentConfig cfg, string password, string remoteDir, string fileName)
        {
            try
            {
                string uri = BuildFtpUri(cfg, remoteDir, fileName);
                FtpWebRequest req = CreateFtpRequest(cfg, password, uri, WebRequestMethods.Ftp.GetDateTimestamp);
                using (FtpWebResponse resp = (FtpWebResponse)req.GetResponse())
                {
                    DateTime utc = resp.LastModified.Kind == DateTimeKind.Utc
                        ? resp.LastModified
                        : resp.LastModified.ToUniversalTime();
                    long ms = (long)(utc - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
                    if (ms > 1577836800000L) return ms; // sanity check (> 2020-01-01)
                }
            }
            catch
            {
                // Some FTP servers disable MDTM; ignore cleanly
            }
            return 0;
        }

        private static Dictionary<string, long> ReadLongMap(string mapPath)
        {
            var result = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
            try
            {
                if (File.Exists(mapPath))
                {
                    var raw = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(mapPath, Encoding.UTF8));
                    if (raw != null)
                    {
                        foreach (var kv in raw)
                        {
                            long val;
                            if (kv.Value != null && long.TryParse(kv.Value.ToString(), out val))
                            {
                                result[kv.Key] = val;
                            }
                        }
                    }
                }
            }
            catch { }
            return result;
        }

        private static string BuildFtpUri(AgentConfig cfg, string remoteDir, string fileName)
        {
            string host = cfg.host.Trim();
            int port = (cfg.port >= 1 && cfg.port <= 65535) ? cfg.port : 21;
            string dirPart = remoteDir == "/" ? "" : remoteDir.TrimEnd('/');
            string filePart = string.IsNullOrEmpty(fileName) ? "" : "/" + Uri.EscapeDataString(fileName);
            return string.Format("ftp://{0}:{1}{2}{3}", host, port, dirPart, filePart);
        }

        private static FtpWebRequest CreateFtpRequest(AgentConfig cfg, string password, string uri, string method)
        {
            FtpWebRequest req = (FtpWebRequest)WebRequest.Create(uri);
            req.Method = method;
            req.Credentials = new NetworkCredential(
                string.IsNullOrWhiteSpace(cfg.username) ? "anonymous" : cfg.username.Trim(),
                password ?? ""
            );
            req.UsePassive = true;
            req.UseBinary = true;
            req.KeepAlive = false;
            req.EnableSsl = cfg.secure;
            req.Timeout = 20000;
            req.ReadWriteTimeout = 30000;
            return req;
        }

        private static void UploadFileFtp(AgentConfig cfg, string password, string remoteDir, string fileName, byte[] data)
        {
            string uri = BuildFtpUri(cfg, remoteDir, fileName);
            FtpWebRequest req = CreateFtpRequest(cfg, password, uri, WebRequestMethods.Ftp.UploadFile);
            req.ContentLength = data.Length;
            using (Stream reqStream = req.GetRequestStream())
            {
                reqStream.Write(data, 0, data.Length);
            }
            using (FtpWebResponse resp = (FtpWebResponse)req.GetResponse())
            {
                // Success
            }
        }

        private static List<string> ListRemoteFilesFtp(AgentConfig cfg, string password, string remoteDir)
        {
            string uri = BuildFtpUri(cfg, remoteDir, "") + "/";
            FtpWebRequest req = CreateFtpRequest(cfg, password, uri, WebRequestMethods.Ftp.ListDirectory);
            var list = new List<string>();
            using (FtpWebResponse resp = (FtpWebResponse)req.GetResponse())
            using (StreamReader reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
            {
                string line;
                while ((line = reader.ReadLine()) != null)
                {
                    string clean = line.Trim();
                    if (string.IsNullOrEmpty(clean)) continue;
                    int slash = clean.LastIndexOf('/');
                    if (slash >= 0) clean = clean.Substring(slash + 1);
                    if (!string.IsNullOrEmpty(clean)) list.Add(clean);
                }
            }
            return list;
        }

        private static byte[] DownloadFileFtp(AgentConfig cfg, string password, string remoteDir, string fileName)
        {
            string uri = BuildFtpUri(cfg, remoteDir, fileName);
            FtpWebRequest req = CreateFtpRequest(cfg, password, uri, WebRequestMethods.Ftp.DownloadFile);
            using (FtpWebResponse resp = (FtpWebResponse)req.GetResponse())
            using (Stream stream = resp.GetResponseStream())
            using (MemoryStream ms = new MemoryStream())
            {
                stream.CopyTo(ms);
                return ms.ToArray();
            }
        }

        private static string DecryptPassword(string dataDir, string passwordEnc, string passwordIv)
        {
            if (string.IsNullOrWhiteSpace(passwordEnc) || string.IsNullOrWhiteSpace(passwordIv)) return "";
            string keyPath = Path.Combine(dataDir, ".sync-agent.dat");
            if (!File.Exists(keyPath))
            {
                keyPath = Path.Combine(dataDir, ".sync-agent.key");
            }
            if (!File.Exists(keyPath))
            {
                throw new FileNotFoundException("کلید رمزنگاری .sync-agent.dat یافت نشد.");
            }
            byte[] key = Convert.FromBase64String(File.ReadAllText(keyPath, Encoding.UTF8).Trim());
            byte[] iv = Convert.FromBase64String(passwordIv.Trim());
            byte[] cipher = Convert.FromBase64String(passwordEnc.Trim());
            using (Aes aes = Aes.Create())
            {
                aes.Key = key;
                aes.IV = iv;
                aes.Mode = CipherMode.CBC;
                aes.Padding = PaddingMode.PKCS7;
                using (ICryptoTransform decryptor = aes.CreateDecryptor())
                using (MemoryStream ms = new MemoryStream(cipher))
                using (CryptoStream cs = new CryptoStream(ms, decryptor, CryptoStreamMode.Read))
                using (StreamReader sr = new StreamReader(cs, Encoding.UTF8))
                {
                    return sr.ReadToEnd();
                }
            }
        }

        private static string NormalizeRemoteDir(string raw)
        {
            string cleaned = (raw ?? "/TaminNet-Sync").Trim().Replace('\\', '/');
            while (cleaned.Contains("//")) cleaned = cleaned.Replace("//", "/");
            if (string.IsNullOrEmpty(cleaned) || cleaned == "/") return "/";
            string[] parts = cleaned.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
            var safe = new List<string>();
            foreach (string p in parts)
            {
                string t = p.Trim();
                if (t == "." || t == "..") throw new InvalidOperationException("مسیر FTP نامعتبر است.");
                safe.Add(t);
            }
            return "/" + string.Join("/", safe.ToArray());
        }

        private static FileStream AcquireLock(string dataDir)
        {
            string lockPath = Path.Combine(dataDir, "taminnet-ftp.lock");
            for (int attempt = 0; attempt < 2; attempt++)
            {
                try
                {
                    FileStream fs = new FileStream(lockPath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                    byte[] info = Encoding.UTF8.GetBytes("{\"agent\":\"TaminNet-Sync\"}");
                    fs.Write(info, 0, info.Length);
                    fs.Flush();
                    return fs;
                }
                catch (IOException)
                {
                    try
                    {
                        if (File.Exists(lockPath))
                        {
                            DateTime mtime = File.GetLastWriteTimeUtc(lockPath);
                            if ((DateTime.UtcNow - mtime).TotalSeconds > 180)
                            {
                                File.Delete(lockPath);
                                continue;
                            }
                        }
                    }
                    catch
                    {
                        // ignore
                    }
                    return null;
                }
            }
            return null;
        }

        private static void ReleaseLock(string dataDir, FileStream lockStream)
        {
            try
            {
                if (lockStream != null) lockStream.Dispose();
            }
            catch { }
            try
            {
                string lockPath = Path.Combine(dataDir, "taminnet-ftp.lock");
                if (File.Exists(lockPath)) File.Delete(lockPath);
            }
            catch { }
        }

        private static Dictionary<string, string> ReadStateMap(string statePath)
        {
            try
            {
                if (File.Exists(statePath))
                {
                    var d = Json.Deserialize<Dictionary<string, string>>(File.ReadAllText(statePath, Encoding.UTF8));
                    if (d != null) return d;
                }
            }
            catch { }
            return new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        }

        private static void WriteStateMap(string statePath, Dictionary<string, string> state)
        {
            WriteBytesAtomic(statePath, Encoding.UTF8.GetBytes(Json.Serialize(state)));
        }

        private static void WriteStatus(string dataDir, string mode, string status, string message, int filesCount)
        {
            try
            {
                long nowMs = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
                var st = new AgentStatus
                {
                    lastRunAt = nowMs,
                    status = status,
                    mode = mode,
                    message = message,
                    filesCount = filesCount
                };
                WriteBytesAtomic(Path.Combine(dataDir, "sync-agent-status.json"), Encoding.UTF8.GetBytes(Json.Serialize(st)));
            }
            catch { }
        }

        private static void WriteBytesAtomic(string targetPath, byte[] bytes)
        {
            string dir = Path.GetDirectoryName(targetPath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            string tmp = targetPath + ".tmp";
            File.WriteAllBytes(tmp, bytes);
            if (File.Exists(targetPath)) File.Delete(targetPath);
            File.Move(tmp, targetPath);
        }

        private static string ComputeSha256Hex(byte[] data)
        {
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(data);
                StringBuilder sb = new StringBuilder(hash.Length * 2);
                foreach (byte b in hash) sb.Append(b.ToString("x2"));
                return sb.ToString();
            }
        }

        private static void Log(string level, string msg)
        {
            try
            {
                string line = string.Format("[{0:yyyy-MM-dd HH:mm:ss}] [{1}] {2}{3}", DateTime.Now, level, msg, Environment.NewLine);
                File.AppendAllText(_logPath, line, Encoding.UTF8);
            }
            catch { }
        }
    }
}
