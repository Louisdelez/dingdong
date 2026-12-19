import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "ch.dowze.dingdong.core"
    compileSdk = 35
    defaultConfig { minSdk = 23 }
    buildTypes { create("qa") { initWith(getByName("release")) } }
    buildFeatures { compose = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        isCoreLibraryDesugaringEnabled = true
    }
}

kotlin { compilerOptions { jvmTarget = JvmTarget.JVM_17 } }

dependencies {
    api(platform(libs.compose.bom))
    api(libs.compose.ui)
    api(libs.compose.foundation)
    api(libs.compose.material3)
    api(libs.activity.compose)
    api(libs.core.ktx)
    api(libs.lifecycle.viewmodel)
    api(libs.lifecycle.runtime)
    api(libs.coroutines.android)
    testImplementation(libs.junit)
    coreLibraryDesugaring(libs.desugar)
}
