package ch.dowze.dingdong.core

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

private val FR = Locale.FRANCE
private fun pattern(p: String) = DateTimeFormatter.ofPattern(p, FR)

fun parseInstant(iso: String?): Instant? = runCatching { java.time.OffsetDateTime.parse(iso).toInstant() }.getOrNull()

fun Instant.ageMinutes() = ChronoUnit.SECONDS.between(this, Instant.now()) / 60.0

fun hour(at: Instant): String = at.atZone(ZoneId.systemDefault()).format(pattern("HH:mm"))

fun dayMonth(at: Instant): String = at.atZone(ZoneId.systemDefault()).format(pattern("d MMMM"))

private fun daysAgo(at: Instant) =
    ChronoUnit.DAYS.between(at.atZone(ZoneId.systemDefault()).toLocalDate(), LocalDate.now())

/** « À l'instant », « Il y a 5 min », « Aujourd'hui, 14:02 », « Hier, 09:10 », « 3 mars, 18:40 ». */
fun relativeTime(at: Instant): String {
    val minutes = Math.round(at.ageMinutes())
    return when {
        minutes < 1 -> "À l'instant"
        minutes < 60 -> "Il y a $minutes min"
        daysAgo(at) == 0L -> "Aujourd'hui, ${hour(at)}"
        daysAgo(at) == 1L -> "Hier, ${hour(at)}"
        else -> "${at.atZone(ZoneId.systemDefault()).format(pattern("d MMM"))}, ${hour(at)}"
    }
}

fun dayLabel(at: Instant): String {
    val date = at.atZone(ZoneId.systemDefault()).toLocalDate()
    return when (daysAgo(at)) {
        0L -> "Aujourd'hui"
        1L -> "Hier"
        else -> date.format(pattern(if (date.year == LocalDate.now().year) "EEEE d MMMM" else "EEEE d MMMM yyyy"))
            .replaceFirstChar { it.titlecase(FR) }
    }
}

fun inviteCode(code: String) = if (code.length > 4) "${code.take(4)}-${code.drop(4)}" else code

fun initials(label: String?) = label.orEmpty().trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
    .take(2).joinToString("") { it.take(1) }.uppercase(FR).ifEmpty { "•" }
