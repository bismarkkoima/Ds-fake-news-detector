package com.repreceipt.app

import java.math.BigDecimal
import java.math.RoundingMode
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

private val DAY = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH)
private val MONTH = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.ENGLISH)

fun LocalDate.pretty(): String = format(DAY)
fun YearMonth.pretty(): String = format(MONTH)

enum class Plan(val label: String, private val months: Long, private val days: Long) {
    SESSION("1 day", 0, 1),
    WEEK("1 week", 0, 7),
    MONTH("1 month", 1, 0),
    QUARTER("3 months", 3, 0),
    HALF("6 months", 6, 0),
    YEAR("1 year", 12, 0),
    CUSTOM("Custom", 0, 1);

    /** Last day covered, inclusive: one month from 12 Dec runs through 11 Jan. */
    fun endFrom(start: LocalDate): LocalDate = start.plusMonths(months).plusDays(days).minusDays(1)
}

/** "December 2026" when the period is whole calendar months, otherwise the exact dates. */
fun periodLabel(start: LocalDate, end: LocalDate): String {
    val whole = start.dayOfMonth == 1 && end == YearMonth.from(end).atEndOfMonth()
    val a = YearMonth.from(start)
    val b = YearMonth.from(end)
    return when {
        whole && a == b -> a.pretty()
        whole -> "${a.pretty()} – ${b.pretty()}"
        start == end -> start.pretty()
        else -> "${start.pretty()} – ${end.pretty()}"
    }
}

/** A renewal continues from the last paid day; a lapsed or new client starts today. */
fun nextStart(paidUntil: LocalDate?, today: LocalDate): LocalDate =
    if (paidUntil != null && !paidUntil.isBefore(today)) paidUntil.plusDays(1) else today

enum class Standing { NEW, PAID, SOON, LAPSED }

fun standing(paidUntil: LocalDate?, today: LocalDate): Standing = when {
    paidUntil == null -> Standing.NEW
    paidUntil.isBefore(today) -> Standing.LAPSED
    ChronoUnit.DAYS.between(today, paidUntil) <= 3 -> Standing.SOON
    else -> Standing.PAID
}

fun standingText(paidUntil: LocalDate?, today: LocalDate): String {
    if (paidUntil == null) return "No payments yet"
    val days = ChronoUnit.DAYS.between(today, paidUntil)
    return when {
        days < -1 -> "Ended ${-days} days ago"
        days == -1L -> "Ended yesterday"
        days == 0L -> "Ends today"
        days == 1L -> "Ends tomorrow"
        days <= 3 -> "Ends in $days days"
        else -> "Paid until ${paidUntil.pretty()}"
    }
}

/** Money is held as hundredths, so totals never pick up rounding errors. */
fun parseAmount(text: String): Long? {
    val value = text.trim().replace(",", "").replace(" ", "").toBigDecimalOrNull() ?: return null
    if (value <= BigDecimal.ZERO || value > BigDecimal("999999999")) return null
    if (value.stripTrailingZeros().scale() > 2) return null
    return value.setScale(2, RoundingMode.UNNECESSARY).movePointRight(2).toLong()
}

fun formatAmount(minor: Long): String {
    val pattern = if (minor % 100 == 0L) "#,##0" else "#,##0.00"
    return DecimalFormat(pattern, DecimalFormatSymbols(Locale.ENGLISH)).format(BigDecimal.valueOf(minor, 2))
}

fun money(currency: String, minor: Long) = "$currency ${formatAmount(minor)}".trim()

/** Turns a number as typed ("0712 345 678") into international digits, or null if it can't be one. */
fun internationalDigits(phone: String, countryCode: String): String? {
    val digits = phone.filter { it in '0'..'9' }
    val cc = countryCode.filter { it in '0'..'9' }
    val full = when {
        digits.isEmpty() -> return null
        phone.trim().startsWith("+") -> digits
        digits.startsWith("00") -> digits.drop(2)
        cc.isEmpty() -> return null
        digits.startsWith("0") -> cc + digits.drop(1)
        digits.startsWith(cc) && digits.length >= cc.length + 9 -> digits
        else -> cc + digits
    }
    return full.takeIf { it.length in 8..15 }
}
