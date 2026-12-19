package ch.dowze.dingdong.core

import android.content.Context
import android.os.Build
import java.security.KeyStore
import java.security.cert.CertificateException
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocketFactory
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

/**
 * Avant Android 7.1.1, le téléphone ne connaît pas les racines Let's Encrypt (ISRG Root X1 et X2)
 * qui signent le certificat du serveur : on les ajoute à celles du système, pour ces versions seulement.
 */
internal object Tls {
    @Volatile private var factory: SSLSocketFactory? = null

    fun factory(context: Context): SSLSocketFactory? {
        if (Build.VERSION.SDK_INT >= 25) return null
        factory?.let { return it }
        return runCatching { build(context) }.getOrNull()?.also { factory = it }
    }

    private fun build(context: Context): SSLSocketFactory {
        val system = trustManager(null)
        val store = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null, null) }
        val certs = CertificateFactory.getInstance("X.509")
        listOf(R.raw.isrg_root_x1, R.raw.isrg_root_x2).forEachIndexed { i, res ->
            context.resources.openRawResource(res).use { store.setCertificateEntry("isrg$i", certs.generateCertificate(it)) }
        }
        val extra = trustManager(store)
        val both = object : X509TrustManager {
            override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) = system.checkClientTrusted(chain, authType)

            override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
                try {
                    system.checkServerTrusted(chain, authType)
                } catch (e: CertificateException) {
                    extra.checkServerTrusted(chain, authType)
                }
            }

            override fun getAcceptedIssuers(): Array<X509Certificate> = system.acceptedIssuers + extra.acceptedIssuers
        }
        return SSLContext.getInstance("TLS").apply { init(null, arrayOf(both), null) }.socketFactory
    }

    private fun trustManager(store: KeyStore?): X509TrustManager =
        TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(store) }
            .trustManagers.filterIsInstance<X509TrustManager>().first()
}
