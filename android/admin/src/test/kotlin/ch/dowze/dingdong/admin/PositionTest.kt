package ch.dowze.dingdong.admin

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PositionTest {
    private val geneva = Position(46.2044, 6.1432)

    @Test
    fun coordinatesAndMapLinks() {
        listOf(
            "46.2044, 6.1432",
            " 46.2044 6.1432 ",
            "46.2044;6.1432",
            "https://www.google.com/maps/@46.2044,6.1432,17z",
            "https://www.google.com/maps/place/X/@1.5,2.5,17z/data=!3d46.2044!4d6.1432",
            "https://maps.google.com/?q=46.2044,6.1432",
            "https://maps.apple.com/?ll=46.2044%2C6.1432",
            "https://www.openstreetmap.org/?mlat=46.2044&mlon=6.1432#map=18/46/6",
        ).forEach { assertEquals(it, geneva, Position.parse(it)) }
    }

    @Test
    fun rejectsTheRest() {
        listOf("", "Rue du Lac 4", "46.2044", "95.0, 6.1", "46.2, 190.0", "https://maps.app.goo.gl/abc").forEach { assertNull(it, Position.parse(it)) }
    }

    @Test
    fun radiusLabels() {
        assertEquals(listOf("100 m", "1 km", "1,5 km"), listOf(100, 1000, 1500).map(::radius))
    }
}
