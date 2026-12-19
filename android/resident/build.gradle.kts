import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

// Clé de signature des versions publiées : hors du dépôt (voir README).
val signing = Properties().apply {
    rootProject.file("signing/signing.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}

android {
    namespace = "ch.dowze.dingdong"
    compileSdk = 35
    defaultConfig {
        applicationId = "ch.dowze.dingdong"
        minSdk = 23
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "SERVER", "\"https://dingdong.dowze.ch\"")
    }
    signingConfigs {
        if (signing.containsKey("storeFile")) create("release") {
            storeFile = rootProject.file("signing/${signing["storeFile"]}")
            storePassword = signing["storePassword"] as String
            keyAlias = signing["keyAlias"] as String
            keyPassword = signing["storePassword"] as String
        }
    }
    buildTypes {
        // Serveur de développement, vu depuis l'émulateur.
        debug {
            applicationIdSuffix = ".debug"
            buildConfigField("String", "SERVER", "\"http://10.0.2.2:8099\"")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release")
        }
        // Version publiée à l'identique (code réduit), mais reliée au serveur de développement.
        create("qa") {
            initWith(getByName("release"))
            applicationIdSuffix = ".qa"
            buildConfigField("String", "SERVER", "\"http://10.0.2.2:8099\"")
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        isCoreLibraryDesugaringEnabled = true
    }
    packaging { resources.excludes += "/META-INF/{AL2.0,LGPL2.1,*.version}" }
}

kotlin { compilerOptions { jvmTarget = JvmTarget.JVM_17 } }

dependencies {
    implementation(project(":core"))
    implementation(libs.unifiedpush.connector)
    implementation(libs.unifiedpush.fcm)
    coreLibraryDesugaring(libs.desugar)
}
